// ============================================================================
// Núcleo da MÁQUINA DE E-MAIL: resolve o público (reaproveitando a segmentação
// do push), cria a campanha + uma linha por destinatário (fila PENDENTE) e
// deixa o envio para o dreno com throttle (`drenarFilaEmail`), que roda pelo
// cron — assim o HTTP responde na hora e o envio sobrevive a restart.
//
// Rastreamento por destinatário: cada e-mail leva um pixel de abertura e um CTA
// que passam por rotas públicas (ver rotas/publicoEmail.ts). A CONVERSÃO é
// atribuída por `objetivo` (um tipo de EventoUsuario) dentro de uma janela de
// 7 dias após o envio.
// ============================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { ambiente } from '../config/ambiente.js';
import {
  CHAVE_EMAIL_ANTIDUP_DIAS,
  CHAVE_EMAIL_TETO_DIA,
  lerTexto,
} from '../config/configStore.js';
import { enviarEmail, montarEmailMarketing } from '../integracoes/email.js';
import { registrarLog } from '../log/auditoria.js';
import { assinarEmail } from './emailToken.js';
import { whereUsuariosPublico, resumoPublico, compararVersao, type Publico } from './pushPublico.js';

/** Janela de atribuição de conversão (dias após o envio). */
export const JANELA_CONVERSAO_DIAS = 7;

/** Intervalo anti-spam entre um e-mail e o seguinte (segundos): 10s a 20s. */
const EMAIL_MIN_SEG = 10;
const EMAIL_MAX_SEG = 20;
/** Janela de envio de e-mail (BRT), todos os dias. */
const EMAIL_JANELA_INICIO = 9;
const EMAIL_JANELA_FIM = 22;
const TZ_BR = 'America/Sao_Paulo';

/** Hora cheia atual no fuso de Brasília (0..23). */
function horaBRT(): number {
  const h = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ_BR,
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  const n = Number(h);
  return Number.isNaN(n) ? 0 : n === 24 ? 0 : n;
}

/** Estamos na janela de envio de e-mail? (9h ≤ agora < 22h, BRT) */
function dentroJanelaEmail(): boolean {
  const h = horaBRT();
  return h >= EMAIL_JANELA_INICIO && h < EMAIL_JANELA_FIM;
}

const sorteiaMs = (minSeg: number, maxSeg: number) =>
  (minSeg + Math.floor(Math.random() * (maxSeg - minSeg + 1))) * 1000;

/** Instante (UTC) da meia-noite de HOJE no fuso de Brasília. */
function inicioDiaBRT(): Date {
  const b = new Date(Date.now() - 3 * 3_600_000);
  b.setUTCHours(0, 0, 0, 0);
  return new Date(b.getTime() + 3 * 3_600_000);
}

async function lerInteiro(chave: string, padrao: number): Promise<number> {
  const t = await lerTexto(chave);
  const n = t != null ? parseInt(t, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : padrao;
}
/** Teto de e-mails de marketing por usuário por dia (0 = sem teto). Default 1. */
export const lerTetoEmail = () => lerInteiro(CHAVE_EMAIL_TETO_DIA, 1);
/** Janela (dias) do anti-duplicado por assunto (0 = desligado). Default 7. */
export const lerAntidupDias = () => lerInteiro(CHAVE_EMAIL_ANTIDUP_DIAS, 7);

/** Quantos e-mails cada usuário JÁ recebeu hoje (BRT). */
async function enviadosEmailHoje(): Promise<Map<string, number>> {
  const rows = await prisma.emailDestinatario.groupBy({
    by: ['usuarioId'],
    where: { status: 'ENVIADO', enviadoEm: { gte: inicioDiaBRT() } },
    _count: { _all: true },
  });
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.usuarioId, r._count._all);
  return m;
}

/** Base pública para montar os links de rastreio (pixel/clique/descadastro). */
function baseRastreio(): string {
  return ambiente.apiPublicaUrl || 'https://api.carteiracac.com';
}

export interface ConteudoCampanha {
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl?: string | null;
  ctaTexto?: string | null;
  ctaUrl?: string | null;
  /** Prioridade (1=baixa, 2=média, 3=alta) para o teto diário por usuário. */
  prioridade?: number | null;
  /** Evento de conversão esperado (tipo de EventoUsuario), ex.: DOC_CRIADO. */
  objetivo?: string | null;
}

/**
 * Resolve os destinatários de e-mail do público: contas que casam nos filtros
 * (mesma segmentação do push), COM e-mail verificado e SEM opt-out de marketing.
 */
/**
 * usuarioIds cujos APARELHOS casam no filtro de versão (desatualizados / versão
 * exata). A versão é do aparelho (DispositivoPush), mas como o aparelho é ligado
 * à conta, dá para filtrar o público de e-mail por versão: um usuário entra se
 * TEM ao menos um aparelho que casa. `null` = sem filtro de versão.
 */
async function usuariosComVersao(p: Publico): Promise<Set<string> | null> {
  if (!p.versaoMenorQue && !p.versaoIgual && !p.versaoMaiorOuIgual) return null;
  const disp = await prisma.dispositivoPush.findMany({
    where: { ativo: true, usuarioId: { not: null } },
    select: { usuarioId: true, appVersao: true },
  });
  const ok = new Set<string>();
  for (const d of disp) {
    if (!d.usuarioId) continue;
    // "Desatualizado": versão < alvo (apps sem versão reportada contam como os
    // mais antigos — igual ao push).
    if (p.versaoMenorQue && !(d.appVersao == null || compararVersao(d.appVersao, p.versaoMenorQue) < 0))
      continue;
    if (p.versaoIgual && !(d.appVersao != null && compararVersao(d.appVersao, p.versaoIgual) === 0))
      continue;
    // "Dessa versão pra cima": só versão conhecida >= o mínimo (igual ao push).
    if (p.versaoMaiorOuIgual && !(d.appVersao != null && compararVersao(d.appVersao, p.versaoMaiorOuIgual) >= 0))
      continue;
    ok.add(d.usuarioId);
  }
  return ok;
}

export async function destinatariosDoPublico(
  p: Publico
): Promise<{ id: string; email: string }[]> {
  const where = await whereUsuariosPublico(p);
  const usuarios = await prisma.usuarioApp.findMany({
    where: { AND: [where, { emailVerificado: true, emailMarketingOptOutEm: null }] },
    select: { id: true, email: true },
  });
  const comVersao = await usuariosComVersao(p);
  return comVersao ? usuarios.filter((u) => comVersao.has(u.id)) : usuarios;
}

export interface ResultadoDisparoEmail {
  campanhaId?: string;
  totalDestinatarios: number;
  /** true quando a `idempotencia` já havia sido usada — nada foi recriado. */
  duplicado?: boolean;
}

/**
 * Cria a campanha e enfileira os destinatários (status PENDENTE). O envio em si
 * acontece depois, no dreno. Idempotência: com `idempotencia`, a campanha é
 * criada como claim; chave repetida → P2002 e retorna sem recriar.
 */
export async function dispararEmailParaPublico(args: {
  conteudo: ConteudoCampanha;
  publico: Publico;
  autorId?: string | null;
  origem?: 'MANUAL' | 'AGENDADO' | 'GATILHO';
  refId?: string | null;
  idempotencia?: string;
}): Promise<ResultadoDisparoEmail> {
  const { conteudo, publico, autorId, origem = 'MANUAL', refId, idempotencia } = args;
  const alvoResumo = resumoPublico(publico);

  let campanha;
  try {
    campanha = await prisma.emailCampanha.create({
      data: {
        assunto: conteudo.assunto,
        titulo: conteudo.titulo,
        corpo: conteudo.corpo,
        imagemUrl: conteudo.imagemUrl ?? null,
        ctaTexto: conteudo.ctaTexto ?? null,
        ctaUrl: conteudo.ctaUrl ?? null,
        objetivo: conteudo.objetivo ?? null,
        prioridade: conteudo.prioridade ?? 1,
        alvoResumo,
        // Público guardado para "Copiar campanha" (recriar com o mesmo alvo).
        publico: JSON.stringify(publico),
        origem,
        refId: refId ?? null,
        autorId: autorId ?? null,
        idempotencia: idempotencia ?? null,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return { totalDestinatarios: 0, duplicado: true };
    }
    throw e;
  }

  const alvos = await destinatariosDoPublico(publico);
  if (alvos.length) {
    // createMany ignora duplicados (unique campanha+usuario), caso haja.
    await prisma.emailDestinatario.createMany({
      data: alvos.map((u) => ({ campanhaId: campanha.id, usuarioId: u.id, email: u.email })),
      skipDuplicates: true,
    });
  }
  await prisma.emailCampanha.update({
    where: { id: campanha.id },
    data: { totalDestinatarios: alvos.length },
  });

  // Chuta o dreno em background para começar já (sem bloquear a resposta).
  void drenarFilaEmail().catch(() => {});

  return { campanhaId: campanha.id, totalDestinatarios: alvos.length };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Trava de reentrância: o dreno do cron e o "chute" pós-envio não podem rodar
// juntos (enviariam o mesmo destinatário duas vezes antes de marcar o status).
let drenando = false;

/** Marca um destinatário como suprimido (não enviado) com o motivo. */
async function suprimir(id: string, motivo: string): Promise<void> {
  await prisma.emailDestinatario.update({
    where: { id },
    data: { status: 'SUPRIMIDO', erro: motivo },
  });
}

/**
 * Dreno da fila de e-mail (anti-spam + anti-flood): envia os PENDENTES um a um,
 * respeitando a janela (9h–22h BRT) e o intervalo de 10–20s. Além disso:
 *  - TETO por usuário/dia: quando a pessoa bate o teto, suas demais mensagens
 *    ESPERAM (não são descartadas) — saem nos próximos dias;
 *  - PRIORIDADE: para cada usuário, sai primeiro a de maior prioridade;
 *  - ANTI-DUPLICADO: não reenvia o mesmo assunto dentro da janela configurada;
 *  - RELEVÂNCIA: se a pessoa já cumpriu o objetivo (ex.: já cadastrou doc), a
 *    mensagem é suprimida.
 * Transacionais (confirmação/reset) NÃO passam por aqui — saem na hora.
 */
export async function drenarFilaEmail(): Promise<number> {
  if (drenando) return 0;
  drenando = true;
  let enviados = 0;
  try {
    const teto = await lerTetoEmail();
    const antidupDias = await lerAntidupDias();
    const enviadosHoje = await enviadosEmailHoje();
    // Usuários que já bateram o teto hoje (atualizado em memória a cada envio).
    const noTeto = new Set<string>();
    if (teto > 0) for (const [u, c] of enviadosHoje) if (c >= teto) noTeto.add(u);

    while (true) {
      if (!dentroJanelaEmail()) break; // fora da janela: espera a reabertura

      // Próximo PENDENTE de MAIOR prioridade cujo usuário está abaixo do teto.
      const d = await prisma.emailDestinatario.findFirst({
        where: { status: 'PENDENTE', usuarioId: { notIn: [...noTeto] } },
        orderBy: [{ campanha: { prioridade: 'desc' } }, { enviadoEm: 'asc' }],
        include: { campanha: true },
      });
      if (!d) break; // fila vazia (ou só restam usuários no teto)

      const c = d.campanha;

      // Relevância: já cumpriu o objetivo desde que a campanha foi criada? Suprime.
      if (c.objetivo) {
        const feito = await prisma.eventoUsuario.findFirst({
          where: { usuarioId: d.usuarioId, tipo: c.objetivo, criadoEm: { gte: c.criadoEm } },
          select: { id: true },
        });
        if (feito) {
          await suprimir(d.id, 'objetivo já cumprido');
          continue;
        }
      }
      // Anti-duplicado: já recebeu este MESMO assunto nos últimos N dias? Suprime.
      if (antidupDias > 0) {
        const corte = new Date(Date.now() - antidupDias * 86_400_000);
        const dup = await prisma.emailDestinatario.findFirst({
          where: {
            usuarioId: d.usuarioId,
            status: 'ENVIADO',
            enviadoEm: { gte: corte },
            NOT: { id: d.id },
            campanha: { assunto: c.assunto },
          },
          select: { id: true },
        });
        if (dup) {
          await suprimir(d.id, 'assunto já enviado recentemente');
          continue;
        }
      }

      const base = baseRastreio();
      const pixelUrl = `${base}/email/px?d=${d.id}`;
      const ctaUrl = c.ctaUrl ? `${base}/email/clk?d=${d.id}` : null;
      const unsubUrl = `${base}/email/descadastrar?u=${d.usuarioId}&s=${assinarEmail(d.usuarioId)}`;

      const conteudo = montarEmailMarketing({
        assunto: c.assunto,
        titulo: c.titulo,
        corpo: c.corpo,
        imagemUrl: c.imagemUrl,
        ctaTexto: c.ctaTexto,
        ctaUrl,
        pixelUrl,
        unsubUrl,
      });

      let ok = false;
      let erro: string | null = null;
      try {
        ok = await enviarEmail({ para: d.email, ...conteudo });
        if (!ok) erro = 'SMTP desligado';
      } catch (e) {
        erro = e instanceof Error ? e.message : 'falha no envio';
      }

      await prisma.emailDestinatario.update({
        where: { id: d.id },
        data: ok
          ? { status: 'ENVIADO', enviadoEm: new Date(), erro: null }
          : { status: 'FALHOU', erro },
      });
      await prisma.emailCampanha.update({
        where: { id: c.id },
        data: ok ? { totalEnviados: { increment: 1 } } : { totalFalhas: { increment: 1 } },
      });
      // Auditoria unificada de envios (/notificacoes): e-mail de campanha entra
      // ao lado de push/WhatsApp, com destino e status por usuário.
      await registrarLog({
        usuarioId: d.usuarioId,
        canal: 'EMAIL',
        tipo: 'CAMPANHA',
        referenciaId: c.id,
        titulo: c.assunto,
        corpo: c.titulo,
        destino: d.email,
        status: ok ? 'OK' : 'FALHOU',
        erro,
      });

      // Intervalo anti-spam só APÓS um envio real; falha segue para o próximo.
      if (ok) {
        enviados++;
        const n = (enviadosHoje.get(d.usuarioId) ?? 0) + 1;
        enviadosHoje.set(d.usuarioId, n);
        if (teto > 0 && n >= teto) noTeto.add(d.usuarioId); // bateu o teto hoje
        await esperar(sorteiaMs(EMAIL_MIN_SEG, EMAIL_MAX_SEG));
      }
    }
    return enviados;
  } finally {
    drenando = false;
  }
}

export interface EstatisticasCampanha {
  totalDestinatarios: number;
  pendentes: number;
  enviados: number;
  falhas: number;
  /** Não enviados por teto/anti-duplicado/relevância. */
  suprimidos: number;
  abriram: number;
  clicaram: number;
  objetivo: string | null;
  converteram: number;
}

/**
 * Funil de uma campanha: enviados → abriram (pixel) → clicaram (CTA) →
 * converteram (fizeram o evento-objetivo em até JANELA_CONVERSAO_DIAS após o
 * envio). A conversão é calculada na hora, cruzando com eventos_usuario.
 */
export async function estatisticasCampanha(
  campanhaId: string
): Promise<EstatisticasCampanha | null> {
  const c = await prisma.emailCampanha.findUnique({ where: { id: campanhaId } });
  if (!c) return null;

  const [total, pendentes, falhas, enviados, suprimidos, abriram, clicaram] = await Promise.all([
    prisma.emailDestinatario.count({ where: { campanhaId } }),
    prisma.emailDestinatario.count({ where: { campanhaId, status: 'PENDENTE' } }),
    prisma.emailDestinatario.count({ where: { campanhaId, status: 'FALHOU' } }),
    prisma.emailDestinatario.count({ where: { campanhaId, status: 'ENVIADO' } }),
    prisma.emailDestinatario.count({ where: { campanhaId, status: 'SUPRIMIDO' } }),
    prisma.emailDestinatario.count({ where: { campanhaId, abriuEm: { not: null } } }),
    prisma.emailDestinatario.count({ where: { campanhaId, clicouEm: { not: null } } }),
  ]);

  let converteram = 0;
  if (c.objetivo) {
    const linhas = await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
      SELECT COUNT(DISTINCT d.usuarioId) AS n
      FROM email_destinatarios d
      JOIN eventos_usuario e
        ON e.usuarioId = d.usuarioId
       AND e.tipo = ${c.objetivo}
       AND e.criadoEm >= d.enviadoEm
       AND e.criadoEm <= DATE_ADD(d.enviadoEm, INTERVAL ${JANELA_CONVERSAO_DIAS} DAY)
      WHERE d.campanhaId = ${campanhaId} AND d.status = 'ENVIADO'`);
    converteram = Number(linhas[0]?.n ?? 0);
  }

  return {
    totalDestinatarios: total,
    pendentes,
    enviados,
    falhas,
    suprimidos,
    abriram,
    clicaram,
    objetivo: c.objetivo,
    converteram,
  };
}
