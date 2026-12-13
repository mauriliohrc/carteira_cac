// ============================================================================
// Crescimento: indicação (referral), bônus de Premium com validade e desconto
// pessoal no despachante (o "presente" do push do 2º dia). Tudo best-effort no
// que toca timeline/sync; a fonte da verdade do desconto e do bônus é o banco.
// ============================================================================
import type { DescontoDespachante } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { prisma } from '../db/cliente.js';
import { registrarEventoUsuario } from './eventoUsuario.js';
import { refletirBonusNoSync } from './bonusSync.js';
import { enviarPush } from '../push/expo.js';

/** Tipos de documento que CONTAM para creditar uma indicação (CR, CRAF, Guia). */
const DOCS_QUE_CREDITAM = ['CR', 'CRAF', 'GUIA_TRAFEGO'];

/** Meses de Premium ganhos por indicação creditada. */
export const MESES_BONUS_INDICACAO = 1;

// ----------------------------------------------------------------- código

/** Alfabeto sem caracteres ambíguos (0/O/1/I) — código legível e ditável. */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function novoCodigo(): string {
  let s = 'CAC';
  for (let i = 0; i < 5; i++) s += ALFABETO[randomInt(0, ALFABETO.length)];
  return s;
}

/** Garante (gerando sob demanda) o código de indicação próprio do usuário. */
export async function garantirCodigoIndicacao(usuarioId: string): Promise<string> {
  const u = await prisma.usuarioApp.findUnique({
    where: { id: usuarioId },
    select: { codigoIndicacao: true },
  });
  if (u?.codigoIndicacao) return u.codigoIndicacao;
  for (let i = 0; i < 6; i++) {
    const cand = novoCodigo();
    try {
      await prisma.usuarioApp.update({ where: { id: usuarioId }, data: { codigoIndicacao: cand } });
      return cand;
    } catch {
      /* colisão no índice único — tenta outro */
    }
  }
  // Fallback determinístico (colisões sucessivas são praticamente impossíveis).
  const cand = `CAC${usuarioId.slice(-5).toUpperCase()}`;
  await prisma.usuarioApp
    .update({ where: { id: usuarioId }, data: { codigoIndicacao: cand } })
    .catch(() => {});
  return cand;
}

// ----------------------------------------------------------------- indicação

/**
 * Registra a indicação quando um novo usuário se cadastra com o código de
 * alguém. Guarda o código cru em `indicadoPor` e cria a `Indicacao` (pendente).
 * Ignora auto-indicação e código inválido. Best-effort.
 */
export async function registrarIndicacaoNoCadastro(
  indicadoId: string,
  codigo: string | null | undefined
): Promise<void> {
  // Totalmente defensivo: é chamado fire-and-forget no cadastro e nunca pode
  // derrubar o processo (ex.: se a migration ainda não criou a coluna/tabela).
  try {
    const cod = (codigo ?? '').trim().toUpperCase();
    if (!cod) return;
    const indicador = await prisma.usuarioApp.findUnique({
      where: { codigoIndicacao: cod },
      select: { id: true, nome: true },
    });
    if (!indicador || indicador.id === indicadoId) return;
    await prisma.usuarioApp
      .update({ where: { id: indicadoId }, data: { indicadoPor: cod } })
      .catch(() => {});
    // `indicadoId` é único: create só vence uma vez. Se já existia (retry do
    // cadastro), não duplica os eventos de histórico.
    const criada = await prisma.indicacao
      .create({ data: { indicadorId: indicador.id, indicadoId } })
      .catch(() => null);
    if (!criada) return;

    const indicado = await prisma.usuarioApp.findUnique({
      where: { id: indicadoId },
      select: { nome: true },
    });
    const nomeIndicador = indicador.nome || 'outro usuário';
    const nomeIndicado = indicado?.nome || 'um novo usuário';
    // Histórico do INDICADO: criou conta por indicação e aguarda documento.
    void registrarEventoUsuario(indicadoId, 'INDICACAO_RECEBIDA', {
      origem: 'SISTEMA',
      descricao: `Criou conta com indicação de ${nomeIndicador}`,
    });
    void registrarEventoUsuario(indicadoId, 'INDICACAO_PENDENTE', {
      origem: 'SISTEMA',
      descricao: 'Aguardando envio de um documento para efetivar a indicação',
    });
    // Histórico do INDICADOR: indicado criou conta, aguardando validação.
    void registrarEventoUsuario(indicador.id, 'INDICACAO_PENDENTE', {
      origem: 'SISTEMA',
      descricao: `Indicado criou uma conta (${nomeIndicado}) — aguardando o envio de um documento para validar`,
    });
  } catch {
    /* nunca propaga */
  }
}

/** O indicado tem ao menos um documento-chave (CR/CRAF/Guia) sincronizado? */
async function temDocumentoQueCredita(usuarioId: string): Promise<boolean> {
  const docs = await prisma.registroSync.findMany({
    where: { usuarioId, tipo: 'documentos', removido: false },
    select: { dados: true },
  });
  return docs.some((d) => {
    try {
      const tipo = (JSON.parse(d.dados) as { tipo?: string }).tipo;
      return !!tipo && DOCS_QUE_CREDITAM.includes(tipo);
    } catch {
      return false;
    }
  });
}

/**
 * Credita a indicação de `indicadoId` quando o indicado sobe um documento-chave
 * (CR/CRAF/Guia). Idempotente. Concede 1 mês de Premium ao INDICADOR (o indicado
 * NÃO ganha). Chamado no push de sync quando um documento novo chega.
 */
export async function creditarIndicacaoSePronto(indicadoId: string): Promise<void> {
  const ind = await prisma.indicacao.findUnique({ where: { indicadoId } });
  if (!ind || ind.creditadaEm) return;
  if (!(await temDocumentoQueCredita(indicadoId))) return;

  // Marca creditada ANTES de conceder (evita corrida de duplo crédito).
  const marcada = await prisma.indicacao.updateMany({
    where: { id: ind.id, creditadaEm: null },
    data: { creditadaEm: new Date() },
  });
  if (marcada.count === 0) return; // outra chamada já creditou

  await concederBonusPremium(ind.indicadorId, MESES_BONUS_INDICACAO, 'INDICACAO');
  await registrarEventoUsuario(ind.indicadorId, 'INDICACAO_CREDITADA', {
    origem: 'SISTEMA',
    descricao: `Indicação creditada: +${MESES_BONUS_INDICACAO} mês de Premium`,
  });
  await registrarEventoUsuario(indicadoId, 'INDICACAO_CONVERTIDA', {
    origem: 'SISTEMA',
    descricao: 'Indicação efetivada: você entrou pelo convite de outro usuário',
  });
  // Avisa o INDICADOR com um push de parabéns (best-effort).
  void notificarIndicadorCreditado(ind.indicadorId, indicadoId);
}

/**
 * Push transacional de parabéns ao indicador quando a indicação é creditada:
 * "Parabéns! Você ganhou +1 mês de Premium pela indicação de <nome>." Mesma
 * mecânica do despachante (tokens ativos do usuário → Expo). Best-effort.
 */
async function notificarIndicadorCreditado(indicadorId: string, indicadoId: string): Promise<void> {
  try {
    const [indicado, disp] = await Promise.all([
      prisma.usuarioApp.findUnique({ where: { id: indicadoId }, select: { nome: true } }),
      prisma.dispositivoPush.findMany({
        where: { usuarioId: indicadorId, ativo: true },
        select: { token: true },
      }),
    ]);
    if (!disp.length) return;
    const primeiro = (indicado?.nome ?? '').trim().split(/\s+/)[0] || 'quem você indicou';
    await enviarPush(disp.map((d) => d.token), {
      titulo: 'Parabéns! 🎉',
      corpo: `Você acabou de ganhar +${MESES_BONUS_INDICACAO} mês de Premium pela indicação de ${primeiro}.`,
      dados: { tipo: 'indicacao', tela: '/indicacao' },
    });
  } catch {
    /* best-effort: nunca quebra o fluxo de crédito */
  }
}

export interface ResumoIndicacao {
  codigo: string;
  /** Quantos se cadastraram com o código. */
  convidados: number;
  /** Quantos já cumpriram a condição (geraram bônus). */
  creditados: number;
  mesesPorIndicacao: number;
}

/** Resumo da indicação do usuário (para a tela de "indique e ganhe"). */
export async function resumoIndicacao(usuarioId: string): Promise<ResumoIndicacao> {
  const codigo = await garantirCodigoIndicacao(usuarioId);
  const [convidados, creditados] = await Promise.all([
    prisma.indicacao.count({ where: { indicadorId: usuarioId } }),
    prisma.indicacao.count({ where: { indicadorId: usuarioId, creditadaEm: { not: null } } }),
  ]);
  return { codigo, convidados, creditados, mesesPorIndicacao: MESES_BONUS_INDICACAO };
}

// ----------------------------------------------------------------- bônus

/**
 * Concede um BÔNUS de Premium (em meses) e reflete no app pelo sync. NÃO é
 * filiação (sem carteirinha/preço de filiado). Também marca o Premium no
 * servidor (para o backoffice) se o usuário ainda não for premium por outra via.
 */
export async function concederBonusPremium(
  usuarioId: string,
  meses: number,
  origem: string
): Promise<void> {
  const inicio = new Date();
  const fim = new Date(inicio);
  fim.setMonth(fim.getMonth() + meses);
  const bonus = await prisma.bonusPremium.create({
    data: { usuarioId, origem, inicioEm: inicio, fimEm: fim },
  });
  const u = await prisma.usuarioApp.findUnique({
    where: { id: usuarioId },
    select: { premium: true },
  });
  if (u && !u.premium) {
    // Marcador do premium: 'INDICACAO' quando o bônus veio de indicação (para
    // distinguir no backoffice/segmentação); 'BONUS' para os demais (presente etc).
    await prisma.usuarioApp.update({
      where: { id: usuarioId },
      data: { premium: true, premiumTipo: origem === 'INDICACAO' ? 'INDICACAO' : 'BONUS' },
    });
  }
  await refletirBonusNoSync(bonus);
  await registrarEventoUsuario(usuarioId, 'BONUS_CONCEDIDO', {
    origem,
    descricao: `Premium bônus por ${meses} mês(es), até ${fim.toISOString().slice(0, 10)}`,
  });
}

/**
 * Rede de segurança no servidor: se o Premium veio de BÔNUS e todos os bônus já
 * venceram, rebaixa (o app já derruba sozinho pela data no sync). Idempotente.
 */
export async function revogarBonusSeVencido(usuarioId: string): Promise<void> {
  const u = await prisma.usuarioApp.findUnique({
    where: { id: usuarioId },
    select: { premiumTipo: true },
  });
  if (u?.premiumTipo !== 'BONUS' && u?.premiumTipo !== 'INDICACAO') return;
  const ativo = await prisma.bonusPremium.count({
    where: { usuarioId, fimEm: { gt: new Date() } },
  });
  if (ativo > 0) return;
  await prisma.usuarioApp.update({
    where: { id: usuarioId },
    data: { premium: false, premiumTipo: null },
  });
}

/**
 * Rede de segurança em LOTE (para o cron): rebaixa todos os usuários cujo
 * premium veio de BÔNUS/INDICAÇÃO e que não têm mais nenhum bônus vigente. O app
 * já derruba sozinho pela data no sync; isto garante que a flag `premium` no
 * servidor (usada no backoffice/segmentação) também acompanhe. Retorna quantos
 * foram rebaixados.
 */
export async function revogarBonusVencidos(agora: Date = new Date()): Promise<number> {
  const candidatos = await prisma.usuarioApp.findMany({
    where: {
      premium: true,
      premiumTipo: { in: ['BONUS', 'INDICACAO'] },
      bonusPremium: { none: { fimEm: { gt: agora } } },
    },
    select: { id: true },
  });
  if (!candidatos.length) return 0;
  await prisma.usuarioApp.updateMany({
    where: { id: { in: candidatos.map((u) => u.id) } },
    data: { premium: false, premiumTipo: null },
  });
  return candidatos.length;
}

// ----------------------------------------------------------------- desconto

/** Desconto disponível (não consumido e dentro do prazo), se houver. */
export async function descontoDisponivel(usuarioId: string): Promise<DescontoDespachante | null> {
  const agora = new Date();
  return prisma.descontoDespachante.findFirst({
    where: {
      usuarioId,
      consumidoEm: null,
      OR: [{ expiraEm: null }, { expiraEm: { gt: agora } }],
    },
    orderBy: { criadoEm: 'desc' },
  });
}

/**
 * Concede o desconto "presente" (idempotente por origem: um ativo por vez).
 * `dias` define a validade (null = sem prazo).
 */
export async function concederDescontoPresente(
  usuarioId: string,
  opts: { percentual?: number; origem?: string; dias?: number | null } = {}
): Promise<DescontoDespachante> {
  const percentual = opts.percentual ?? 10;
  const origem = opts.origem ?? 'PRESENTE_D2';
  const existente = await prisma.descontoDespachante.findFirst({
    where: { usuarioId, origem, consumidoEm: null },
  });
  if (existente) return existente;
  const expiraEm = opts.dias ? new Date(Date.now() + opts.dias * 86_400_000) : null;
  const d = await prisma.descontoDespachante.create({
    data: { usuarioId, percentual, origem, expiraEm },
  });
  await registrarEventoUsuario(usuarioId, 'PRESENTE_RESGATADO', {
    origem: 'APP',
    descricao: `Desconto de ${percentual}% no despachante${
      expiraEm ? ` (até ${expiraEm.toISOString().slice(0, 10)})` : ''
    }`,
  });
  return d;
}

/**
 * Calcula o total já com o desconto disponível aplicado. NÃO consome — devolve o
 * total novo e o desconto escolhido (chame {@link marcarDescontoConsumido} após
 * criar o pedido). Sem desconto, devolve o total original e `desconto: null`.
 */
export async function aplicarDescontoDisponivel(
  usuarioId: string,
  totalCentavos: number
): Promise<{
  totalCentavos: number;
  desconto: { id: string; percentual: number; valorCentavos: number } | null;
}> {
  const d = await descontoDisponivel(usuarioId);
  if (!d) return { totalCentavos, desconto: null };
  const valorCentavos = Math.round((totalCentavos * d.percentual) / 100);
  return {
    totalCentavos: Math.max(0, totalCentavos - valorCentavos),
    desconto: { id: d.id, percentual: d.percentual, valorCentavos },
  };
}

/** Marca o desconto como consumido por um processo (auditoria). */
export async function marcarDescontoConsumido(
  descontoId: string,
  processoId: string,
  valorCentavos: number
): Promise<void> {
  await prisma.descontoDespachante.update({
    where: { id: descontoId },
    data: { consumidoEm: new Date(), processoId, valorCentavos },
  });
}
