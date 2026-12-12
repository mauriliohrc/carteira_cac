import type {
  ExecucaoProva,
  InscricaoProva,
  ModalidadeProva,
  ProvaLiga,
} from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { ranquear } from '../dominio/ranking.js';

/** Converte a lista de calibres (array no app) para o JSON guardado no banco. */
export function serializarCalibres(calibres?: string[] | null): string | null {
  if (!calibres || calibres.length === 0) return null;
  return JSON.stringify(calibres);
}

/** Lê o JSON de calibres guardado; devolve [] quando null/ inválido. */
export function lerCalibres(valor: string | null): string[] {
  if (!valor) return [];
  try {
    const arr = JSON.parse(valor);
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

type ProvaComRelacoes = ProvaLiga & {
  entidades?: { entidadeId: string }[];
  modalidades?: ModalidadeProva[];
  _count?: { modalidades?: number; inscricoes?: number };
};

export function apresentarProva(p: ProvaComRelacoes) {
  return {
    id: p.id,
    nome: p.nome,
    descricao: p.descricao,
    bannerUrl: p.bannerUrl,
    regras: p.regras,
    abrangencia: p.abrangencia,
    valorPacoteCentavos: p.valorPacoteCentavos,
    dataInicio: p.dataInicio.toISOString(),
    dataFim: p.dataFim.toISOString(),
    ativo: p.ativo,
    disponivel: p.disponivel,
    entidadeIds: p.entidades?.map((e) => e.entidadeId) ?? [],
    totalModalidades: p._count?.modalidades ?? p.modalidades?.length ?? 0,
    totalInscricoes: p._count?.inscricoes ?? 0,
    modalidades: p.modalidades?.map((m) => apresentarModalidade(m)) ?? undefined,
    criadoEm: p.criadoEm.toISOString(),
  };
}

type ModalidadeComContagem = ModalidadeProva & { _count?: { inscricoes?: number } };

export function apresentarModalidade(m: ModalidadeComContagem) {
  return {
    id: m.id,
    provaId: m.provaId,
    nome: m.nome,
    descricao: m.descricao,
    regras: m.regras,
    ordenamento: m.ordenamento,
    categoriaArmamento: m.categoriaArmamento,
    calibresPermitidos: lerCalibres(m.calibresPermitidos),
    distanciaMetros: m.distanciaMetros,
    valorCentavos: m.valorCentavos,
    permiteMultiplasInscricoes: m.permiteMultiplasInscricoes,
    dataInicio: m.dataInicio?.toISOString() ?? null,
    dataFim: m.dataFim?.toISOString() ?? null,
    modeloAlvoId: m.modeloAlvoId ?? null,
    totalInscricoes: m._count?.inscricoes ?? 0,
  };
}

type InscricaoComRelacoes = InscricaoProva & {
  execucao?: ExecucaoProva | null;
  usuario?: { nome: string; cpf: string } | null;
  modalidade?: { nome: string } | null;
};

export function apresentarInscricao(i: InscricaoComRelacoes) {
  return {
    id: i.id,
    provaId: i.provaId,
    modalidadeId: i.modalidadeId,
    modalidadeNome: i.modalidade?.nome ?? null,
    usuarioId: i.usuarioId,
    usuarioNome: i.usuario?.nome ?? null,
    armaId: i.armaId,
    armaEspecie: i.armaEspecie,
    armaCalibre: i.armaCalibre,
    armaNumeroSerie: i.armaNumeroSerie,
    crafNumero: i.crafNumero,
    status: i.status,
    valorCentavos: i.valorCentavos,
    invoiceUrl: i.invoiceUrl,
    pagoEm: i.pagoEm?.toISOString() ?? null,
    criadoEm: i.criadoEm.toISOString(),
    execucao: i.execucao ? apresentarExecucao(i.execucao) : null,
  };
}

export function apresentarExecucao(e: ExecucaoProva) {
  return {
    id: e.id,
    inscricaoId: e.inscricaoId,
    identificadorAuditoria: e.identificadorAuditoria,
    realizadaEm: e.realizadaEm?.toISOString() ?? null,
    youtubeVideoId: e.youtubeVideoId,
    youtubeUrl: e.youtubeUrl,
    statusUpload: e.statusUpload,
    /** Plano B: vídeo guardado no servidor (não expõe o caminho em disco). */
    temVideoServidor: Boolean(e.videoArquivo),
    videoCompactado: e.videoCompactado,
    alvoUploadId: e.alvoUploadId,
    geminiContagem: e.geminiContagem ? safeParse(e.geminiContagem) : null,
    geminiPontuacao: e.geminiPontuacao,
    marcacaoAlvo: e.marcacaoAlvo ? safeParse(e.marcacaoAlvo) : null,
    statusModeracao: e.statusModeracao,
    pontuacaoFinal: e.pontuacaoFinal,
    justificativa: e.justificativa,
    moderadorId: e.moderadorId,
    moderadoEm: e.moderadoEm?.toISOString() ?? null,
    criadoEm: e.criadoEm.toISOString(),
  };
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/**
 * Monta o ranking de uma modalidade a partir das execuções ACEITAS (uma por
 * usuário — a melhor, conforme o `ordenamento`). Reaproveita `ranquear()`, o
 * mesmo motor das competições das entidades. Null se a modalidade não existe.
 */
export async function montarRankingModalidade(modalidadeId: string) {
  const modalidade = await prisma.modalidadeProva.findUnique({ where: { id: modalidadeId } });
  if (!modalidade) return null;

  const execs = await prisma.execucaoProva.findMany({
    where: {
      statusModeracao: 'ACEITO',
      pontuacaoFinal: { not: null },
      inscricao: { modalidadeId },
    },
    include: { inscricao: { include: { usuario: { select: { id: true, nome: true } } } } },
  });

  const melhorPorUsuario = new Map<string, { usuarioId: string; nome: string; pontuacao: number }>();
  const execPorUsuario = new Map<string, string>();
  for (const e of execs) {
    const u = e.inscricao.usuario;
    const pont = e.pontuacaoFinal as number;
    const atual = melhorPorUsuario.get(u.id);
    const melhor =
      !atual || (modalidade.ordenamento === 'MENOR' ? pont < atual.pontuacao : pont > atual.pontuacao);
    if (melhor) {
      melhorPorUsuario.set(u.id, { usuarioId: u.id, nome: u.nome, pontuacao: pont });
      execPorUsuario.set(u.id, e.id);
    }
  }

  const ranqueados = ranquear([...melhorPorUsuario.values()], modalidade.ordenamento);
  return {
    modalidade: apresentarModalidade(modalidade),
    ranking: ranqueados.map((r) => ({
      usuarioId: r.usuarioId,
      nome: r.nome,
      pontuacao: r.pontuacao,
      posicao: r.posicao,
      execucaoId: execPorUsuario.get(r.usuarioId) ?? null,
    })),
  };
}
