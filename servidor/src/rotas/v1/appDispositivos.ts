import type { FastifyInstance } from 'fastify';
import { prisma } from '../../db/cliente.js';
import { registrarDispositivoSchema } from '../../dominio/validacao.js';
import { exigirApp, usuarioAppOpcional } from '../../http/guardas.js';
import { sincronizarVinculosSH } from '../../integracoes/vinculos.js';
import { registrarEventoUsuario } from '../../dominio/eventoUsuario.js';

const JANELA_VINCULOS_MS = 6 * 60 * 60 * 1000; // revê filiação na SH no máx. a cada 6h
// Janela mínima entre dois eventos ACESSO do mesmo usuário (~1 por dia). Esse
// log alimenta o dashboard de reconquista (voltou X tempo depois do push).
const JANELA_ACESSO_MS = 20 * 60 * 60 * 1000;

/**
 * Dispositivos de push e sinal de presença do usuário do app.
 *
 * O registro de dispositivo é PÚBLICO de propósito: queremos o token mesmo de
 * usuários anônimos (ainda sem conta), para poder enviar "Todos". Se vier um
 * token de autenticação, o aparelho é associado à conta; senão fica anônimo.
 */
export async function rotasDispositivosAppV1(app: FastifyInstance) {
  // Registra/atualiza o token deste aparelho. Associa à conta se autenticado.
  app.post('/app/dispositivos', async (req, reply) => {
    const { token, plataforma, appVersao, premium, premiumTipo } =
      registrarDispositivoSchema.parse(req.body);
    const usuarioId = usuarioAppOpcional(req); // null = anônimo

    // Premium do APARELHO (cobre compras anônimas). Só grava quando o app mandou
    // (apps antigos não mandam → mantém o valor atual). Perder o premium zera o tipo.
    const dadosPremium: Record<string, unknown> = {};
    if (typeof premium === 'boolean') {
      dadosPremium.premium = premium;
      dadosPremium.premiumTipo = premium ? premiumTipo ?? null : null;
    }

    // appVersao só é gravada quando veio (apps antigos não mandam): num update
    // nunca sobrescreve o valor conhecido com null.
    await prisma.dispositivoPush.upsert({
      where: { token },
      create: { token, plataforma, usuarioId, ativo: true, ...(appVersao ? { appVersao } : {}), ...dadosPremium },
      update: { plataforma, usuarioId, ativo: true, ...(appVersao ? { appVersao } : {}), ...dadosPremium },
    });

    if (usuarioId) {
      await prisma.usuarioApp.update({
        where: { id: usuarioId },
        data: { ultimoAcessoEm: new Date() },
      });
    }

    reply.code(204);
    return null;
  });

  // Logout: desassocia o aparelho da conta (volta a anônimo; segue recebendo "Todos").
  app.post('/app/dispositivos/desassociar', async (req, reply) => {
    const { token } = req.body as { token?: string };
    if (token) {
      await prisma.dispositivoPush.updateMany({
        where: { token },
        data: { usuarioId: null },
      });
    }
    reply.code(204);
    return null;
  });

  // Heartbeat de presença: chamado quando o app renderiza notícias / volta ao foco.
  // Aproveita para, de tempos em tempos, revisar a filiação na Shooting House e
  // vincular o usuário às entidades em que ele é sócio ativo e adimplente.
  app.post('/app/presenca', { preHandler: exigirApp() }, async (req) => {
    const id = req.usuario!.id;
    const corpo = (req.body ?? {}) as { premium?: boolean; premiumTipo?: string | null };

    // Retrocompatível: apps antigos mandam só `premium` (booleano). O
    // `premiumTipo` é opcional e só grava quando vem um valor conhecido;
    // perder o premium zera o tipo.
    const tiposValidos = ['CUPOM', 'MENSAL', 'ANUAL', 'ANUAL_PARCEIRO', 'FILIACAO', 'TRIAL'];
    // Lê o estado anterior uma vez: serve ao rótulo Churn e ao log de ACESSO.
    const antes = await prisma.usuarioApp.findUnique({
      where: { id },
      select: { ultimoAcessoEm: true, premiumTipo: true },
    });
    const dados: Record<string, unknown> = { ultimoAcessoEm: new Date() };
    if (typeof corpo.premium === 'boolean') {
      dados.premium = corpo.premium;
      if (!corpo.premium) {
        // Perder o premium zera o tipo — MENOS os marcadores gerenciados pelo
        // servidor, que têm ciclo próprio e não devem ser apagados pelo app:
        // "Churn" (manual), e os premiums de origem não-loja (filiação, bônus,
        // indicação). Assim o app reportar "sem premium" não derruba o marcador.
        const PRESERVA = ['CHURN', 'FILIACAO', 'BONUS', 'INDICACAO'];
        dados.premiumTipo =
          antes?.premiumTipo && PRESERVA.includes(antes.premiumTipo) ? antes.premiumTipo : null;
      }
    }
    if (typeof corpo.premiumTipo === 'string' && tiposValidos.includes(corpo.premiumTipo)) {
      // Não rebaixa o marcador TRIAL (derivado do webhook da loja) para o tipo do
      // plano que o app reporta: a conversão trial→pago vem pelo webhook, que é a
      // autoridade. Só o próprio 'TRIAL' pode (re)afirmar o trial por aqui.
      if (antes?.premiumTipo !== 'TRIAL' || corpo.premiumTipo === 'TRIAL') {
        dados.premiumTipo = corpo.premiumTipo;
      }
    }

    const u = await prisma.usuarioApp.update({
      where: { id },
      data: dados,
      select: { cpf: true, vinculosCheckEm: true },
    });

    // Log de ACESSO (no máx. ~1/dia por usuário): timeline para o dashboard de
    // reconquista medir "voltou X tempo depois do push". Best-effort.
    if (!antes?.ultimoAcessoEm || Date.now() - antes.ultimoAcessoEm.getTime() > JANELA_ACESSO_MS) {
      void registrarEventoUsuario(id, 'ACESSO', { origem: 'APP' });
    }

    const venceu =
      !u.vinculosCheckEm || Date.now() - u.vinculosCheckEm.getTime() > JANELA_VINCULOS_MS;
    if (venceu) {
      // Marca já para evitar chamadas concorrentes; roda em segundo plano.
      await prisma.usuarioApp.update({ where: { id }, data: { vinculosCheckEm: new Date() } });
      void sincronizarVinculosSH(id, u.cpf).catch(() => {});
    }

    return { ok: true };
  });
}
