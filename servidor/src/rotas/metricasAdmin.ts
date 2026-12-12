import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';

/** Ordem canônica dos passos do onboarding (igual à máquina de estado do app). */
const PASSOS = ['conta', 'validar', 'cr', 'craf', 'liga'] as const;

/**
 * Métricas de produto para o backoffice. Hoje: o funil de onboarding + a
 * conversão da liga, contando APARELHOS distintos (anonId) por evento/passo
 * numa janela de dias. Usa groupBy (não raw SQL) para manter a convenção do
 * projeto: cada combinação (evento, passo, anonId) vira uma linha, então contar
 * linhas por (evento, passo) já é a contagem de aparelhos distintos.
 */
export async function rotasMetricasAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  app.get('/api/admin/metricas/funil', async (req) => {
    const q = req.query as { dias?: string };
    const dias = Math.min(Math.max(Number(q.dias) || 30, 1), 180);
    const desde = new Date(Date.now() - dias * 86_400_000);

    const grupos = await prisma.eventoApp.groupBy({
      by: ['evento', 'passo', 'anonId'],
      where: { criadoEm: { gte: desde } },
    });

    const cont = new Map<string, number>();
    for (const g of grupos) {
      const chave = `${g.evento}|${g.passo ?? ''}`;
      cont.set(chave, (cont.get(chave) ?? 0) + 1);
    }
    const n = (evento: string, passo = '') => cont.get(`${evento}|${passo}`) ?? 0;

    return {
      dias,
      iniciaram: n('onb_iniciou'),
      passos: PASSOS.map((passo) => ({
        passo,
        entraram: n('onb_passo_entrou', passo),
        pularam: n('onb_pulou', passo),
      })),
      docSubiram: n('onb_doc_subiu'),
      concluiram: n('onb_concluiu'),
      liga: {
        vista: n('liga_vista'),
        filiou: n('liga_filiou'),
        mensal: n('liga_mensal'),
        recusou: n('liga_recusou'),
      },
    };
  });

  /**
   * Conversão das automações de reengajamento (push server-side logado por
   * usuário em LogNotificacao). Para cada gatilho, numa janela de `dias`:
   *  - enviados: usuários que receberam o push (status OK);
   *  - voltaram: ultimoAcessoEm posterior ao envio (APROXIMADO — um só timestamp);
   *  - janela24/72/7d: voltas PRECISAS via log de ACESSO (só a partir de agora);
   *  - converteram: completaram a ação-alvo (arma/doc/assinatura) após o envio.
   */
  app.get('/api/admin/metricas/push-conversao', async (req) => {
    const q = req.query as { dias?: string };
    const dias = Math.min(Math.max(Number(q.dias) || 30, 1), 180);
    const desde = new Date(Date.now() - dias * 86_400_000);
    const DIA = 86_400_000;

    const GATILHOS: { tipo: string; rotulo: string; acaoTipos: string[]; acaoRotulo: string }[] = [
      { tipo: 'BOAS_VINDAS', rotulo: 'Boas-vindas', acaoTipos: ['ARMA_CRIADA', 'DOC_CRIADO'], acaoRotulo: 'cadastrou arma ou documento' },
      { tipo: 'SEM_ARMA_7D', rotulo: '7 dias sem cadastrar arma', acaoTipos: ['ARMA_CRIADA'], acaoRotulo: 'cadastrou uma arma' },
      { tipo: 'INATIVO_30D', rotulo: '30 dias sem acessar', acaoTipos: [], acaoRotulo: 'voltou a acessar o app' },
      { tipo: 'WINBACK', rotulo: 'Winback (ex-premium)', acaoTipos: ['ASSINATURA_ATIVA'], acaoRotulo: 'reativou a assinatura' },
    ];

    const gatilhos = [];
    for (const g of GATILHOS) {
      const logs = await prisma.logNotificacao.findMany({
        where: { canal: 'PUSH', tipo: g.tipo, status: 'OK', criadoEm: { gte: desde }, usuarioId: { not: null } },
        select: { usuarioId: true, criadoEm: true },
        orderBy: { criadoEm: 'asc' },
      });
      // Primeiro envio por usuário na janela (dedup; a automação manda uma vez).
      const envioPorUsuario = new Map<string, Date>();
      for (const l of logs) {
        if (l.usuarioId && !envioPorUsuario.has(l.usuarioId)) envioPorUsuario.set(l.usuarioId, l.criadoEm);
      }
      const userIds = [...envioPorUsuario.keys()];
      const enviados = userIds.length;

      let voltaram = 0;
      let janela24 = 0;
      let janela72 = 0;
      let janela7d = 0;
      let comLogAcesso = 0;
      let converteram = 0;

      if (enviados > 0) {
        // Voltou (aproximado): último acesso posterior ao envio.
        const usuarios = await prisma.usuarioApp.findMany({
          where: { id: { in: userIds } },
          select: { id: true, ultimoAcessoEm: true },
        });
        for (const u of usuarios) {
          const env = envioPorUsuario.get(u.id)!;
          if (u.ultimoAcessoEm && u.ultimoAcessoEm.getTime() > env.getTime()) voltaram++;
        }

        // Janelas precisas: menor evento ACESSO posterior ao envio, por usuário.
        const acessos = await prisma.eventoUsuario.findMany({
          where: { usuarioId: { in: userIds }, tipo: 'ACESSO', criadoEm: { gte: desde } },
          select: { usuarioId: true, criadoEm: true },
        });
        const menorDiff = new Map<string, number>();
        for (const a of acessos) {
          if (!a.usuarioId) continue;
          const env = envioPorUsuario.get(a.usuarioId);
          if (!env) continue;
          const diff = a.criadoEm.getTime() - env.getTime();
          if (diff <= 0) continue;
          const cur = menorDiff.get(a.usuarioId);
          if (cur === undefined || diff < cur) menorDiff.set(a.usuarioId, diff);
        }
        for (const diff of menorDiff.values()) {
          comLogAcesso++;
          if (diff <= DIA) janela24++;
          if (diff <= 3 * DIA) janela72++;
          if (diff <= 7 * DIA) janela7d++;
        }

        // Converteram: completaram a ação-alvo após o envio.
        if (g.acaoTipos.length) {
          const evs = await prisma.eventoUsuario.findMany({
            where: { usuarioId: { in: userIds }, tipo: { in: g.acaoTipos }, criadoEm: { gte: desde } },
            select: { usuarioId: true, criadoEm: true },
          });
          const fez = new Set<string>();
          for (const ev of evs) {
            if (!ev.usuarioId) continue;
            const env = envioPorUsuario.get(ev.usuarioId);
            if (env && ev.criadoEm.getTime() > env.getTime()) fez.add(ev.usuarioId);
          }
          converteram = fez.size;
        } else {
          // Sem ação específica (INATIVO_30D): a conversão É voltar a acessar.
          converteram = voltaram;
        }
      }

      gatilhos.push({
        tipo: g.tipo,
        rotulo: g.rotulo,
        acaoRotulo: g.acaoRotulo,
        temAcao: g.acaoTipos.length > 0,
        enviados,
        voltaram,
        converteram,
        janela24,
        janela72,
        janela7d,
        comLogAcesso,
      });
    }

    return { dias, gatilhos };
  });
}
