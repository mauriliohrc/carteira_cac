// ============================================================================
// AGENDADOR DE PUSH: a cada minuto, verifica os agendamentos ativos e dispara
// os que "venceram" no horário de BRASÍLIA. Repete nos dias da semana escolhidos
// (0=Dom .. 6=Sáb), dentro do intervalo [inicioEm, fimEm]. Garante no máximo UM
// disparo por dia por agendamento (dedup por `ultimoDisparoEm`). Se o servidor
// estiver fora no minuto exato, dispara no primeiro tick após o horário do dia.
// ============================================================================
import { prisma } from '../db/cliente.js';
import { dispararPushParaPublico, type Publico } from './pushPublico.js';

const INTERVALO_MS = 60_000; // verifica a cada minuto
const TZ = 'America/Sao_Paulo'; // Brasília (sem horário de verão desde 2019)

interface Logger {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

/** Partes do relógio de Brasília para uma data: dia (YMD), hora (HH:MM) e dia da semana (0..6). */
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
  const ymd = `${get('year')}-${get('month')}-${get('day')}`;
  const hhmm = `${get('hour')}:${get('minute')}`;
  const mapa: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { ymd, hhmm, dow: mapa[get('weekday')] ?? 0 };
}

/** YMD (calendário) de uma coluna `@db.Date`, que o Prisma devolve em meia-noite UTC. */
function ymdUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Deve disparar AGORA? (horário de Brasília) */
function deveDisparar(
  ag: {
    diasSemana: string;
    horario: string;
    inicioEm: Date;
    fimEm: Date | null;
    ultimoDisparoEm: Date | null;
  },
  agora: Date
): boolean {
  const { ymd: hoje, hhmm, dow } = partesBrasilia(agora);
  const dias = ag.diasSemana.split(',').map((n) => Number(n));
  if (!dias.includes(dow)) return false; // hoje não é um dos dias marcados
  if (hoje < ymdUTC(ag.inicioEm)) return false; // ainda não começou
  if (ag.fimEm && hoje > ymdUTC(ag.fimEm)) return false; // já terminou
  if (hhmm < ag.horario) return false; // ainda não chegou no horário de hoje
  // Já disparou hoje? (dedup — um por dia)
  if (ag.ultimoDisparoEm && partesBrasilia(ag.ultimoDisparoEm).ymd === hoje) return false;
  return true;
}

async function rodar(log?: Logger): Promise<void> {
  const agora = new Date();
  const ativos = await prisma.pushAgendado.findMany({ where: { ativo: true } });

  for (const ag of ativos) {
    try {
      // Encerra automaticamente agendamentos cujo fim já passou (não voltam a disparar).
      if (ag.fimEm && partesBrasilia(agora).ymd > ymdUTC(ag.fimEm)) {
        await prisma.pushAgendado.update({ where: { id: ag.id }, data: { ativo: false } });
        continue;
      }
      if (!deveDisparar(ag, agora)) continue;

      let publico: Publico;
      let dados: Record<string, string> | undefined;
      try {
        publico = JSON.parse(ag.publico) as Publico;
      } catch {
        log?.error({ id: ag.id }, '[push agendado] público inválido (JSON) — pulando');
        continue;
      }
      if (ag.dados) {
        try {
          dados = JSON.parse(ag.dados) as Record<string, string>;
        } catch {
          dados = undefined;
        }
      }

      const r = await dispararPushParaPublico({
        titulo: ag.titulo,
        corpo: ag.corpo,
        dados,
        publico,
        autorId: ag.autorId,
        prefixoHistorico: 'Agendado',
      });

      const resumo =
        `${r.totalUsuarios} usuário(s) · ${r.totalTokens} aparelho(s) · ${r.aceitos} aceito(s)` +
        (r.falhas ? ` · ${r.falhas} falha(s)` : '');
      await prisma.pushAgendado.update({
        where: { id: ag.id },
        data: { ultimoDisparoEm: agora, ultimaExecucaoResumo: resumo },
      });
      log?.info({ id: ag.id, ...r }, '[push agendado] disparado');
    } catch (e) {
      log?.error({ id: ag.id, e }, '[push agendado] falha ao disparar');
    }
  }
}

/** Liga o agendador: roda pouco depois do boot e depois a cada minuto. */
export function iniciarCronPushAgendado(log?: Logger): void {
  // `unref` evita segurar o processo vivo só por causa do timer.
  setTimeout(() => void rodar(log).catch(() => {}), 45_000).unref();
  setInterval(() => void rodar(log).catch(() => {}), INTERVALO_MS).unref();
}
