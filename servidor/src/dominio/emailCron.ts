// ============================================================================
// CRON DA MÁQUINA DE E-MAIL (a cada minuto):
//  1) drena a fila de envio (throttle de SMTP);
//  2) dispara campanhas AGENDADAS que venceram no horário de Brasília;
//  3) avalia GATILHOS comportamentais e envia a quem passou a se qualificar
//     (uma vez por usuário, dedupe em emails_gatilho_envios).
// Espelha pushAgendadoCron (fuso, claim atômico, idempotência).
// ============================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import {
  dispararEmailParaPublico,
  drenarFilaEmail,
  type ConteudoCampanha,
} from './emailCampanha.js';
import { type Publico } from './pushPublico.js';

const INTERVALO_MS = 60_000;
const TZ = 'America/Sao_Paulo';
/** Máximo de novos destinatários por gatilho por tick (o resto entra no próximo). */
const LOTE_GATILHO = 200;
/** Teto de novos destinatários por gatilho por DIA — evita blast do backlog ao
 *  ativar um gatilho; o restante vai nos dias seguintes (ramp-up seguro). */
const LIMITE_GATILHO_DIA = 150;

interface Logger {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

function partesBrasilia(d: Date): { ymd: string; hhmm: string; dow: number } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = fmt.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const mapa: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    ymd: `${get('year')}-${get('month')}-${get('day')}`,
    hhmm: `${get('hour')}:${get('minute')}`,
    dow: mapa[get('weekday')] ?? 0,
  };
}

const ymdUTC = (d: Date): string => d.toISOString().slice(0, 10);

function deveDisparar(
  ag: { diasSemana: string; horario: string; inicioEm: Date; fimEm: Date | null; ultimoDisparoEm: Date | null },
  agora: Date
): boolean {
  const { ymd: hoje, hhmm, dow } = partesBrasilia(agora);
  const dias = ag.diasSemana.split(',').map((n) => Number(n));
  if (!dias.includes(dow)) return false;
  if (hoje < ymdUTC(ag.inicioEm)) return false;
  if (ag.fimEm && hoje > ymdUTC(ag.fimEm)) return false;
  if (hhmm < ag.horario) return false;
  if (ag.ultimoDisparoEm && partesBrasilia(ag.ultimoDisparoEm).ymd === hoje) return false;
  return true;
}

// ---------------------------------------------------------------- agendados
async function rodarAgendados(agora: Date, log?: Logger): Promise<void> {
  const ativos = await prisma.emailAgendado.findMany({ where: { ativo: true } });
  for (const ag of ativos) {
    try {
      if (ag.fimEm && partesBrasilia(agora).ymd > ymdUTC(ag.fimEm)) {
        await prisma.emailAgendado.update({ where: { id: ag.id }, data: { ativo: false } });
        continue;
      }
      if (!deveDisparar(ag, agora)) continue;

      // Claim atômico do disparo de hoje (compare-and-set em ultimoDisparoEm).
      const claim = await prisma.emailAgendado.updateMany({
        where: { id: ag.id, ultimoDisparoEm: ag.ultimoDisparoEm },
        data: { ultimoDisparoEm: agora },
      });
      if (claim.count === 0) continue;

      let publico: Publico;
      try {
        publico = JSON.parse(ag.publico) as Publico;
      } catch {
        log?.error({ id: ag.id }, '[email agendado] público inválido (JSON) — pulando');
        continue;
      }
      const conteudo: ConteudoCampanha = {
        assunto: ag.assunto,
        titulo: ag.titulo,
        corpo: ag.corpo,
        imagemUrl: ag.imagemUrl,
        ctaTexto: ag.ctaTexto,
        ctaUrl: ag.ctaUrl,
        objetivo: ag.objetivo,
        prioridade: ag.prioridade,
      };
      const r = await dispararEmailParaPublico({
        conteudo,
        publico,
        autorId: ag.autorId,
        origem: 'AGENDADO',
        refId: ag.id,
        idempotencia: `age:${ag.id}:${partesBrasilia(agora).ymd}`,
      });
      const resumo = r.duplicado
        ? 'já disparado hoje'
        : `${r.totalDestinatarios} destinatário(s) enfileirado(s)`;
      await prisma.emailAgendado.update({
        where: { id: ag.id },
        data: { ultimaExecucaoResumo: resumo },
      });
      log?.info({ id: ag.id, ...r }, '[email agendado] disparado');
    } catch (e) {
      log?.error({ id: ag.id, e }, '[email agendado] falha ao disparar');
    }
  }
}

// ----------------------------------------------------------------- gatilhos
/** Monta o `where` de UsuarioApp para a condição do gatilho. */
function wherePorCondicao(condicao: string, aposDias: number): Prisma.UsuarioAppWhereInput {
  const corte = new Date(Date.now() - aposDias * 86_400_000);
  const base: Prisma.UsuarioAppWhereInput = {
    ativo: true,
    emailVerificado: true,
    emailMarketingOptOutEm: null,
  };
  switch (condicao) {
    case 'SEM_DOCUMENTO':
      return {
        ...base,
        criadoEm: { lte: corte },
        registrosSync: { none: { tipo: 'documentos', removido: false } },
      };
    case 'SEM_ARMA':
      return {
        ...base,
        criadoEm: { lte: corte },
        registrosSync: { none: { tipo: 'armas', removido: false } },
      };
    case 'NAO_PREMIUM':
      return { ...base, criadoEm: { lte: corte }, premium: false };
    case 'INATIVO':
      return { ...base, OR: [{ ultimoAcessoEm: null }, { ultimoAcessoEm: { lt: corte } }] };
    default:
      // Condição desconhecida: não casa ninguém (id impossível).
      return { ...base, id: '__sem_ninguem__' };
  }
}

async function rodarGatilhos(log?: Logger): Promise<void> {
  const ativos = await prisma.emailGatilho.findMany({ where: { ativo: true } });
  for (const g of ativos) {
    try {
      // Teto diário: quantos este gatilho já enviou hoje (limita o ramp-up).
      const inicioDia = new Date();
      inicioDia.setUTCHours(0, 0, 0, 0);
      const enviadosHoje = await prisma.emailGatilhoEnvio.count({
        where: { gatilhoId: g.id, enviadoEm: { gte: inicioDia } },
      });
      const restante = LIMITE_GATILHO_DIA - enviadosHoje;
      if (restante <= 0) continue;

      const where = wherePorCondicao(g.condicao, g.aposDias);
      const candidatos = await prisma.usuarioApp.findMany({
        where,
        select: { id: true, email: true },
        take: Math.min(LOTE_GATILHO, restante),
      });
      if (!candidatos.length) continue;

      const ids = candidatos.map((c) => c.id);
      const jaEnviados = new Set(
        (
          await prisma.emailGatilhoEnvio.findMany({
            where: { gatilhoId: g.id, usuarioId: { in: ids } },
            select: { usuarioId: true },
          })
        ).map((x) => x.usuarioId)
      );
      const novos = candidatos.filter((c) => !jaEnviados.has(c.id));
      if (!novos.length) continue;

      const campanha = await prisma.emailCampanha.create({
        data: {
          assunto: g.assunto,
          titulo: g.titulo,
          corpo: g.corpo,
          imagemUrl: g.imagemUrl,
          ctaTexto: g.ctaTexto,
          ctaUrl: g.ctaUrl,
          objetivo: g.objetivo,
          prioridade: g.prioridade,
          alvoResumo: `Gatilho: ${g.nome}`,
          origem: 'GATILHO',
          refId: g.id,
          autorId: g.autorId,
          totalDestinatarios: novos.length,
        },
      });
      await prisma.emailDestinatario.createMany({
        data: novos.map((u) => ({ campanhaId: campanha.id, usuarioId: u.id, email: u.email })),
        skipDuplicates: true,
      });
      // Marca como já enviados para este gatilho (nunca repete).
      await prisma.emailGatilhoEnvio.createMany({
        data: novos.map((u) => ({ gatilhoId: g.id, usuarioId: u.id })),
        skipDuplicates: true,
      });
      log?.info({ id: g.id, novos: novos.length }, '[email gatilho] enfileirado');
    } catch (e) {
      log?.error({ id: g.id, e }, '[email gatilho] falha ao avaliar');
    }
  }
}

let rodando = false;

async function rodar(log?: Logger): Promise<void> {
  if (rodando) return;
  rodando = true;
  try {
    const agora = new Date();
    await rodarAgendados(agora, log);
    await rodarGatilhos(log);
    // Drena a fila por último (envia o que foi enfileirado agora e o que sobrou).
    await drenarFilaEmail();
  } catch (e) {
    log?.error({ e }, '[email cron] falha');
  } finally {
    rodando = false;
  }
}

/** Liga o cron de e-mail: roda pouco depois do boot e depois a cada minuto. */
export function iniciarCronEmail(log?: Logger): void {
  setTimeout(() => void rodar(log).catch(() => {}), 50_000).unref();
  setInterval(() => void rodar(log).catch(() => {}), INTERVALO_MS).unref();
}
