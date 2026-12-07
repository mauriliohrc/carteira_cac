import type { FastifyInstance } from 'fastify';
import { usuarioAppOpcional } from '../../http/guardas.js';
import { eventosAppSchema } from '../../dominio/validacao.js';
import { registrarEventosApp, type EventoAppEntrada } from '../../dominio/eventoApp.js';
import { registrarEventoUsuario } from '../../dominio/eventoUsuario.js';

/**
 * Eventos do funil que também entram na TIMELINE do usuário logado (não só no
 * analytics anônimo), para medir por pessoa o ciclo de onboarding/reengajamento:
 * entrou no passo, concluiu, foi encaminhado, recusou, e o push do 2º dia
 * (agendado/aberto). Mapa nome-do-evento → rótulo da timeline.
 */
const TIMELINE: Record<string, { tipo: string; rotulo: string }> = {
  onb_passo_entrou: { tipo: 'ONB_PASSO', rotulo: 'Onboarding — entrou no passo' },
  onb_concluiu: { tipo: 'ONB_CONCLUIU', rotulo: 'Onboarding — concluiu' },
  onb_tornar_cac: { tipo: 'ONB_TORNAR_CAC', rotulo: 'Onboarding — quis se tornar CAC' },
  onb_sem_interesse: { tipo: 'ONB_SEM_INTERESSE', rotulo: 'Onboarding — sem interesse em ser CAC' },
  reeng_agendado: { tipo: 'REENGAJAMENTO_AGENDADO', rotulo: 'Reengajamento — push agendado' },
  reeng_aberto: { tipo: 'REENGAJAMENTO_ABERTO', rotulo: 'Reengajamento — push aberto' },
};

/** Rótulo final da timeline, acrescentando o passo/variante quando houver. */
function descricaoTimeline(e: EventoAppEntrada, rotulo: string): string {
  const extra =
    e.passo ||
    (e.meta && typeof e.meta === 'object'
      ? String((e.meta as Record<string, unknown>).variante ?? (e.meta as Record<string, unknown>).tela ?? '')
      : '');
  return extra ? `${rotulo} (${extra})` : rotulo;
}

/**
 * Ingestão de eventos de produto do app (funil de onboarding, conversão da liga).
 * Público: funciona anônimo (anonId do aparelho) e, se houver token, associa à
 * conta. Best-effort — sempre responde ok, mesmo que o registro falhe, para o
 * app jamais depender disto.
 */
export async function rotasEventosAppV1(app: FastifyInstance) {
  app.post('/app/eventos', async (req) => {
    const { anonId, plataforma, appVersao, eventos } = eventosAppSchema.parse(req.body);
    const usuarioId = usuarioAppOpcional(req);
    await registrarEventosApp(eventos, { anonId, usuarioId, plataforma, appVersao });

    // Logado: espelha os marcos do ciclo na timeline do usuário (para medir por
    // pessoa). Best-effort e sem bloquear a resposta.
    if (usuarioId) {
      for (const e of eventos) {
        const m = TIMELINE[e.evento];
        if (m) {
          void registrarEventoUsuario(usuarioId, m.tipo, {
            origem: 'APP',
            descricao: descricaoTimeline(e, m.rotulo),
            meta: e.meta ?? (e.passo ? { passo: e.passo } : undefined),
          });
        }
      }
    }
    return { ok: true };
  });
}
