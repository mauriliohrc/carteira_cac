// ============================================================================
// Núcleo compartilhado do PUSH por público: resolve QUEM é atingido a partir dos
// filtros combináveis (AND) e dispara. Usado tanto pelo envio manual do
// backoffice (`pushAdmin.ts`) quanto pelo agendador automático
// (`pushAgendadoCron.ts`). Mantém uma única fonte de verdade da segmentação.
// ============================================================================
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { enviarPush } from '../push/expo.js';

/** Público como filtros combináveis (AND). Ver `publicoPushSchema`. */
export type Publico = {
  base: 'CONTAS' | 'TODOS' | 'ANONIMOS' | 'USUARIO';
  usuarioId?: string;
  plataformas?: ('IOS' | 'ANDROID')[];
  entidadeId?: string;
  excluirEntidadeIds?: string[];
  semArma?: boolean;
  semEmail?: boolean;
  inativosDias?: number;
  versaoMenorQue?: string;
  versaoIgual?: string;
  versaoMaiorOuIgual?: string;
  // Categorias combináveis (AND entre si e com o resto).
  premium?: 'PREMIUM' | 'NAO_PREMIUM' | 'PREMIUM_GRATUITO' | 'NUNCA_PREMIUM';
  filiado?: 'SIM' | 'NAO';
  acervos?: ('ATIRADOR' | 'CACA' | 'COLECAO' | 'DEFESA_PESSOAL')[];
};

const ROTULO_ACERVO: Record<string, string> = {
  ATIRADOR: 'Atiradores',
  CACA: 'Caçadores',
  COLECAO: 'Colecionadores',
  DEFESA_PESSOAL: 'Defesa pessoal',
};

/** usuarioIds com ao menos uma arma sincronizada em QUALQUER dos acervos (OR). */
async function usuariosComAcervos(acervos: string[]): Promise<string[]> {
  if (!acervos.length) return [];
  const linhas = await prisma.$queryRaw<{ usuarioId: string }[]>(Prisma.sql`
    SELECT DISTINCT usuarioId FROM registros_sync
    WHERE tipo = 'armas' AND removido = 0 AND usuarioId IS NOT NULL
      AND JSON_UNQUOTE(JSON_EXTRACT(dados, '$.acervo')) IN (${Prisma.join(acervos)})`);
  return linhas.map((l) => l.usuarioId);
}

/** Tem alguma categoria de conta marcada (premium/filiação/acervo)? */
function temCategoria(p: Publico): boolean {
  return !!(p.premium || p.filiado || p.acervos?.length);
}

/**
 * Fragmentos de `where` (UsuarioApp) para as categorias combináveis. Cada filtro
 * é um AND; acervo é OR entre os tipos, resolvido em usuarioIds (lista vazia →
 * id impossível, para não casar todos sem querer).
 */
async function categoriaWheres(p: Publico): Promise<Prisma.UsuarioAppWhereInput[]> {
  const and: Prisma.UsuarioAppWhereInput[] = [];
  if (p.premium === 'PREMIUM') and.push({ premium: true });
  else if (p.premium === 'NAO_PREMIUM') and.push({ premium: false });
  else if (p.premium === 'PREMIUM_GRATUITO') and.push({ premium: true, premiumTipo: 'CUPOM' });
  else if (p.premium === 'NUNCA_PREMIUM')
    and.push({
      premium: false,
      premiumTipo: null,
      assinaturas: { none: {} },
      bonusPremium: { none: {} },
    });
  if (p.filiado === 'SIM')
    and.push({ filiacoes: { some: { status: 'ativa', vigenteAte: { gt: new Date() } } } });
  else if (p.filiado === 'NAO')
    and.push({ filiacoes: { none: { status: 'ativa', vigenteAte: { gt: new Date() } } } });
  if (p.acervos?.length) {
    const ids = await usuariosComAcervos(p.acervos);
    and.push({ id: { in: ids.length ? ids : ['__sem_ninguem__'] } });
  }
  return and;
}

/** Rótulos legíveis das categorias, para o histórico. */
function rotulosCategoria(p: Publico): string[] {
  const r: string[] = [];
  if (p.premium === 'PREMIUM') r.push('Premium');
  else if (p.premium === 'NAO_PREMIUM') r.push('Não premium');
  else if (p.premium === 'PREMIUM_GRATUITO') r.push('Premium gratuito');
  else if (p.premium === 'NUNCA_PREMIUM') r.push('Nunca premium');
  if (p.filiado === 'SIM') r.push('Filiados');
  else if (p.filiado === 'NAO') r.push('Não filiados');
  if (p.acervos?.length) r.push(p.acervos.map((a) => ROTULO_ACERVO[a] ?? a).join('/'));
  return r;
}

/**
 * Compara versões de marketing ("1.8.1" vs "1.8.0") por segmentos numéricos.
 * Retorna <0 se a<b, 0 se iguais, >0 se a>b. Segmentos ausentes contam como 0.
 */
export function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Resumo legível do público, guardado no histórico (coluna alvoTipo). */
export function resumoPublico(p: Publico): string {
  const partes: string[] = [
    p.base === 'TODOS'
      ? 'Todos'
      : p.base === 'ANONIMOS'
        ? 'Sem cadastro'
        : p.base === 'USUARIO'
          ? 'Um usuário'
          : 'Contas',
  ];
  if (p.plataformas?.length === 1) partes.push(p.plataformas[0] === 'IOS' ? 'iOS' : 'Android');
  if (p.entidadeId) partes.push('Entidade');
  if (p.excluirEntidadeIds?.length)
    partes.push(`Exceto ${p.excluirEntidadeIds.length} entidade(s)`);
  if (p.semArma) partes.push('Sem arma');
  if (p.semEmail) partes.push('E-mail não validado');
  if (p.inativosDias) partes.push(`Inativos ${p.inativosDias}d`);
  if (p.versaoMenorQue) partes.push(`Desatualizados (< ${p.versaoMenorQue})`);
  if (p.versaoIgual) partes.push(`Versão ${p.versaoIgual}`);
  if (p.versaoMaiorOuIgual) partes.push(`Versão ${p.versaoMaiorOuIgual}+`);
  partes.push(...rotulosCategoria(p));
  return partes.join(' · ');
}

/**
 * Resolve os tokens de aparelho conforme os filtros combinados (AND).
 * `base` decide o ponto de partida; os demais campos restringem. ANONIMOS só
 * aceita o filtro de plataforma; os de conta não se aplicam a quem não tem conta.
 */
export async function tokensDoPublico(
  p: Publico
): Promise<{ tokens: string[]; totalUsuarios: number }> {
  const porPlataforma: Prisma.DispositivoPushWhereInput = p.plataformas?.length
    ? { plataforma: { in: p.plataformas } }
    : {};
  const temFiltroConta = !!(
    p.entidadeId ||
    p.semArma ||
    p.semEmail ||
    p.inativosDias ||
    temCategoria(p)
  );
  const sel = { token: true, appVersao: true } as const;

  let disp: { token: string; appVersao: string | null }[] = [];
  let totalUsuarios = 0;

  if (p.base === 'ANONIMOS') {
    disp = await prisma.dispositivoPush.findMany({
      where: { ativo: true, usuarioId: null, ...porPlataforma },
      select: sel,
    });
  } else if (p.base === 'TODOS' && !temFiltroConta) {
    disp = await prisma.dispositivoPush.findMany({
      where: { ativo: true, ...porPlataforma },
      select: sel,
    });
    totalUsuarios = await prisma.usuarioApp.count({ where: { ativo: true } });
  } else {
    const where: Prisma.UsuarioAppWhereInput = { ativo: true };
    if (p.base === 'USUARIO' && p.usuarioId) where.id = p.usuarioId;
    if (p.entidadeId) where.vinculos = { some: { entidadeId: p.entidadeId } };
    if (p.semArma) where.registrosSync = { none: { tipo: 'armas', removido: false } };
    if (p.semEmail) where.emailVerificado = false;
    if (p.inativosDias) {
      const corte = new Date(Date.now() - p.inativosDias * 86_400_000);
      where.OR = [{ ultimoAcessoEm: null }, { ultimoAcessoEm: { lt: corte } }];
    }
    const cats = await categoriaWheres(p);
    const whereFinal = cats.length ? { AND: [where, ...cats] } : where;
    const usuarios = await prisma.usuarioApp.findMany({ where: whereFinal, select: { id: true } });
    const ids = usuarios.map((u) => u.id);
    totalUsuarios = ids.length;
    disp = ids.length
      ? await prisma.dispositivoPush.findMany({
          where: { usuarioId: { in: ids }, ativo: true, ...porPlataforma },
          select: sel,
        })
      : [];
  }

  // Exclusão por entidade (vale para qualquer base; anônimos nunca têm vínculo).
  if (p.excluirEntidadeIds?.length) {
    const excluidos = await prisma.dispositivoPush.findMany({
      where: {
        ativo: true,
        usuario: { vinculos: { some: { entidadeId: { in: p.excluirEntidadeIds } } } },
      },
      select: { token: true },
    });
    const bloqueados = new Set(excluidos.map((d) => d.token));
    disp = disp.filter((d) => !bloqueados.has(d.token));
  }

  const corte = p.versaoMenorQue;
  const exata = p.versaoIgual;
  const minimo = p.versaoMaiorOuIgual;
  const tokens = disp
    .filter((d) => {
      if (corte && !(d.appVersao == null || compararVersao(d.appVersao, corte) < 0)) return false;
      if (exata && !(d.appVersao != null && compararVersao(d.appVersao, exata) === 0)) return false;
      // "Dessa versão pra cima": só aparelhos com versão conhecida >= o mínimo
      // (sem versão reportada NÃO entra — não dá para garantir que é recente).
      if (minimo && !(d.appVersao != null && compararVersao(d.appVersao, minimo) >= 0)) return false;
      return true;
    })
    .map((d) => d.token);

  return { tokens, totalUsuarios };
}

/**
 * `where` de CONTAS a partir do público, para disparos que precisam dos dados
 * de cada usuário (não só dos tokens). Só vale para quem tem conta — ANONIMOS
 * não se aplica. Mesmos filtros combináveis (AND) de `tokensDoPublico`.
 */
export async function whereUsuariosPublico(p: Publico): Promise<Prisma.UsuarioAppWhereInput> {
  const where: Prisma.UsuarioAppWhereInput = { ativo: true };
  if (p.base === 'USUARIO' && p.usuarioId) where.id = p.usuarioId;
  if (p.entidadeId) where.vinculos = { some: { entidadeId: p.entidadeId } };
  if (p.excluirEntidadeIds?.length)
    where.NOT = { vinculos: { some: { entidadeId: { in: p.excluirEntidadeIds } } } };
  if (p.semArma) where.registrosSync = { none: { tipo: 'armas', removido: false } };
  if (p.semEmail) where.emailVerificado = false;
  if (p.inativosDias) {
    const corte = new Date(Date.now() - p.inativosDias * 86_400_000);
    where.OR = [{ ultimoAcessoEm: null }, { ultimoAcessoEm: { lt: corte } }];
  }
  const cats = await categoriaWheres(p);
  return cats.length ? { AND: [where, ...cats] } : where;
}

export interface ResultadoDisparo {
  totalUsuarios: number;
  totalTokens: number;
  aceitos: number;
  falhas: number;
  /** true quando a `idempotencia` já havia sido usada — NADA foi reenviado. */
  duplicado?: boolean;
}

/**
 * Dispara um push para o público: resolve os tokens, envia pela Expo, desativa
 * os tokens mortos e registra a linha no histórico (`EnvioPush`). É o caminho
 * único usado pelo envio manual e pelo agendador.
 *
 * Idempotência: quando vem `idempotencia`, a linha do histórico é criada ANTES
 * do envio (claim). Uma segunda chamada com a MESMA chave — duplo-clique, retry
 * de rede, dois ticks do cron — colide no índice único e retorna sem reenviar.
 */
export async function dispararPushParaPublico(args: {
  titulo: string;
  corpo: string;
  dados?: Record<string, string>;
  publico: Publico;
  autorId?: string | null;
  /** Prefixo no resumo do histórico (ex.: "Agendado"). */
  prefixoHistorico?: string;
  /** Chave de idempotência (cliente ou determinística do cron). */
  idempotencia?: string;
}): Promise<ResultadoDisparo> {
  const { titulo, corpo, dados, publico, autorId, prefixoHistorico, idempotencia } = args;
  const resumo = resumoPublico(publico);
  const alvoTipo = prefixoHistorico ? `${prefixoHistorico} · ${resumo}` : resumo;
  const alvoRef = publico.entidadeId ?? publico.usuarioId ?? null;
  // Guarda os filtros e o deep-link para "Copiar campanha" (recriar idêntico).
  const publicoJson = JSON.stringify(publico);
  const dadosJson = dados ? JSON.stringify(dados) : null;

  // Claim idempotente: cria a linha antes de enviar; chave repetida → P2002 e
  // abortamos sem reenviar. Sem chave, segue o fluxo antigo (cria no fim).
  let registroId: string | null = null;
  if (idempotencia) {
    try {
      const reg = await prisma.envioPush.create({
        data: {
          titulo, corpo, alvoTipo, alvoRef,
          publico: publicoJson, dados: dadosJson,
          autorId: autorId ?? null, idempotencia,
        },
      });
      registroId = reg.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { totalUsuarios: 0, totalTokens: 0, aceitos: 0, falhas: 0, duplicado: true };
      }
      throw e;
    }
  }

  const { tokens, totalUsuarios } = await tokensDoPublico(publico);
  const resultado = await enviarPush(tokens, { titulo, corpo, dados });

  // Desativa tokens que a Expo diz não existirem mais.
  const mortos = resultado.erros
    .filter((e) => /DeviceNotRegistered/i.test(e.motivo))
    .map((e) => e.token);
  if (mortos.length) {
    await prisma.dispositivoPush.updateMany({
      where: { token: { in: mortos } },
      data: { ativo: false },
    });
  }

  const totais = {
    totalUsuarios,
    totalTokens: tokens.length,
    totalAceitos: resultado.aceitos,
  };
  if (registroId) {
    // Preenche os totais na linha já reivindicada.
    await prisma.envioPush.update({ where: { id: registroId }, data: totais });
  } else {
    await prisma.envioPush.create({
      data: {
        titulo, corpo, alvoTipo, alvoRef,
        publico: publicoJson, dados: dadosJson,
        autorId: autorId ?? null, ...totais,
      },
    });
  }

  return {
    totalUsuarios,
    totalTokens: tokens.length,
    aceitos: resultado.aceitos,
    falhas: resultado.erros.length,
  };
}
