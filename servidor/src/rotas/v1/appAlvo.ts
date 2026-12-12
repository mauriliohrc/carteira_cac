import type { FastifyInstance } from 'fastify';
import { prisma } from '../../db/cliente.js';
import { exigirApp } from '../../http/guardas.js';
import { proibido } from '../../http/erros.js';

/**
 * Feature ANÁLISE DE ALVO (coach de técnica): limite diário no plano gratuito
 * (à prova de burla — contado no servidor), telemetria de uso e perfil de tiro
 * (agregação dos fundamentos das análises, base p/ aulas/drills no futuro).
 */
const LIMITE_GRATIS = 1; // grátis: 1 análise/dia; premium: ilimitado

function inicioDoDia(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function rotasAlvoAppV1(app: FastifyInstance) {
  app.addHook('preHandler', exigirApp());

  async function ehPremium(usuarioId: string): Promise<boolean> {
    const u = await prisma.usuarioApp.findUnique({ where: { id: usuarioId }, select: { premium: true } });
    return !!u?.premium;
  }
  async function analisesHoje(usuarioId: string): Promise<number> {
    return prisma.eventoAlvo.count({
      where: { usuarioId, tipo: 'ANALISE', criadoEm: { gte: inicioDoDia() } },
    });
  }

  // Quanto ainda pode analisar hoje (o app consulta antes de analisar).
  app.get('/app/alvo/limite', async (req) => {
    const usuarioId = req.usuario!.id;
    const [premium, usadasHoje] = await Promise.all([ehPremium(usuarioId), analisesHoje(usuarioId)]);
    return { premium, limite: LIMITE_GRATIS, usadasHoje, podeAnalisar: premium || usadasHoje < LIMITE_GRATIS };
  });

  // Telemetria leve: ABRIU (abriu a aba) / FOTO (escolheu a foto).
  app.post('/app/alvo/evento', async (req) => {
    const usuarioId = req.usuario!.id;
    const b = (req.body ?? {}) as { tipo?: string };
    const tipo = b.tipo === 'FOTO' ? 'FOTO' : 'ABRIU';
    await prisma.eventoAlvo.create({ data: { usuarioId, tipo } });
    return { ok: true };
  });

  // Registra uma ANÁLISE concluída (ENFORCE do limite no servidor) + guarda os
  // fundamentos p/ o perfil de tiro. `dados` = {molde, mao, nDisparos, fundamentos}.
  app.post('/app/alvo/analise', async (req) => {
    const usuarioId = req.usuario!.id;
    const b = (req.body ?? {}) as { dados?: unknown };
    if (!(await ehPremium(usuarioId))) {
      if ((await analisesHoje(usuarioId)) >= LIMITE_GRATIS) throw proibido('limite_diario');
    }
    const dados = b.dados ? JSON.stringify(b.dados).slice(0, 8000) : null;
    await prisma.eventoAlvo.create({ data: { usuarioId, tipo: 'ANALISE', dados } });
    return { ok: true, usadasHoje: await analisesHoje(usuarioId) };
  });

  // Perfil de tiro: fundamentos mais frequentes do usuário (p/ aulas/drills).
  app.get('/app/alvo/perfil', async (req) => {
    const usuarioId = req.usuario!.id;
    const eventos = await prisma.eventoAlvo.findMany({
      where: { usuarioId, tipo: 'ANALISE' },
      orderBy: { criadoEm: 'desc' },
      take: 200,
      select: { dados: true, criadoEm: true },
    });
    const contagem: Record<string, number> = {};
    for (const e of eventos) {
      try {
        const d = e.dados ? (JSON.parse(e.dados) as { fundamentos?: { id?: string }[] }) : null;
        for (const f of d?.fundamentos ?? []) if (f?.id) contagem[f.id] = (contagem[f.id] ?? 0) + 1;
      } catch {
        /* ignora análise com dados inválidos */
      }
    }
    const topFundamentos = Object.entries(contagem)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, n]) => ({ id, n }));
    return { totalAnalises: eventos.length, topFundamentos, ultimaEm: eventos[0]?.criadoEm ?? null };
  });
}
