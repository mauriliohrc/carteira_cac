import type { FiliacaoLiga } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { registrarEventoUsuario } from './eventoUsuario.js';
import { garantirCertificadoNoAcervo, refletirFiliacaoNoSync } from './filiacaoSync.js';
import { resolverConfigFiliacao } from './filiacaoConfig.js';
import { criarCliente, criarAssinatura, cobrancasDaAssinatura } from '../integracoes/asaas.js';
import { invalido, naoAutorizado } from '../http/erros.js';

/** Vínculo associativo de 1 ano (legislação / validade PF). */
export const MESES_VINCULO = 12;

/** Status possíveis de uma filiação. */
export const STATUS_FILIACAO = [
  'pendente_pagamento',
  'ativa',
  'suspensa',
  'vencida',
  'cancelada',
] as const;

/** True se o usuário tem filiação ATIVA e vigente (liga). Base do preço filiado. */
export async function usuarioFiliado(usuarioId: string): Promise<boolean> {
  const n = await prisma.filiacaoLiga.count({
    where: { usuarioId, status: 'ativa', vigenteAte: { gt: new Date() } },
  });
  return n > 0;
}

export function adicionarMeses(base: Date, meses: number): Date {
  const d = new Date(base);
  d.setMonth(d.getMonth() + meses);
  return d;
}

/**
 * Filiação ativa CONCEDE o Premium no servidor (premiumTipo='FILIACAO'), para o
 * backoffice refletir na hora — independente do heartbeat do app. O app também
 * libera localmente ao ver a filiação ativa no sync.
 */
export async function concederPremiumFiliacao(usuarioId: string): Promise<void> {
  await prisma.usuarioApp.update({
    where: { id: usuarioId },
    data: { premium: true, premiumTipo: 'FILIACAO' },
  });
}

/**
 * Ao encerrar a filiação, rebaixa o Premium SE ele veio da filiação e não há
 * OUTRA filiação ativa e vigente. Premium de loja/cupom (outro premiumTipo) não
 * é tocado. Corrige o "Federado" obsoleto quando a filiação vence/cancela.
 */
export async function revogarPremiumFiliacao(usuarioId: string): Promise<void> {
  const u = await prisma.usuarioApp.findUnique({
    where: { id: usuarioId },
    select: { premiumTipo: true },
  });
  if (u?.premiumTipo !== 'FILIACAO') return;
  const aindaAtiva = await prisma.filiacaoLiga.count({
    where: { usuarioId, status: 'ativa', vigenteAte: { gt: new Date() } },
  });
  if (aindaAtiva > 0) return;
  await prisma.usuarioApp.update({
    where: { id: usuarioId },
    data: { premium: false, premiumTipo: null },
  });
}

/**
 * Piso do número de filiação: a numeração começa num patamar alto para transmitir
 * volume (em vez de 000001). O próximo número é sempre MAIOR número já emitido + 1,
 * com piso aqui — então nunca regride, mesmo após renumerações.
 */
export const PISO_NUMERO_FILIACAO = 3292;

/** Sufixo numérico de um número de filiação ("2026-003292" → 3292). */
export function sufixoNumeroFiliacao(numero: string | null | undefined): number {
  const m = /(\d+)\s*$/.exec(numero ?? '');
  return m ? Number(m[1]) : 0;
}

/** Gera um número de filiação único e legível: "AAAA-003292" (começa alto). */
async function gerarNumeroFiliacao(): Promise<string> {
  const ano = new Date().getFullYear();
  const numeradas = await prisma.filiacaoLiga.findMany({
    where: { numeroFiliacao: { not: null } },
    select: { numeroFiliacao: true },
  });
  // Próximo = maior sufixo já usado + 1, com piso em PISO_NUMERO_FILIACAO.
  let prox = PISO_NUMERO_FILIACAO;
  for (const f of numeradas) prox = Math.max(prox, sufixoNumeroFiliacao(f.numeroFiliacao) + 1);
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const candidato = `${ano}-${String(prox + tentativa).padStart(6, '0')}`;
    const existe = await prisma.filiacaoLiga.findUnique({ where: { numeroFiliacao: candidato } });
    if (!existe) return candidato;
  }
  // Fallback improvável (corrida): sufixo por timestamp.
  return `${ano}-${Date.now().toString().slice(-6)}`;
}

/**
 * Ativa (ou renova) uma filiação: atribui número no 1º aceite, marca 'ativa' e
 * estende a vigência por {@link MESES_VINCULO} (renovação soma a partir do fim
 * atual se ainda vigente). Reflete no sync e registra na timeline. Reutilizado
 * pelo webhook do Asaas e pelo script de migração de legados.
 */
export async function ativarFiliacao(
  filiacao: FiliacaoLiga,
  opcoes: { meses?: number; origemEvento?: string } = {}
): Promise<FiliacaoLiga> {
  const meses = opcoes.meses ?? MESES_VINCULO;
  const agora = new Date();
  const baseVigencia = filiacao.vigenteAte > agora ? filiacao.vigenteAte : agora;
  const numeroFiliacao = filiacao.numeroFiliacao ?? (await gerarNumeroFiliacao());
  const atualizada = await prisma.filiacaoLiga.update({
    where: { id: filiacao.id },
    data: {
      status: 'ativa',
      numeroFiliacao,
      vigenteAte: adicionarMeses(baseVigencia, meses),
    },
  });
  await refletirFiliacaoNoSync(atualizada);
  await concederPremiumFiliacao(atualizada.usuarioId);
  // Anexa (ou atualiza) o certificado no acervo do usuário — não bloqueia a
  // ativação se a geração do PDF falhar (o lazy em GET /filiacao recupera).
  try {
    await garantirCertificadoNoAcervo(atualizada, { regenerar: true });
  } catch {
    /* geração do certificado é best-effort */
  }
  await registrarEventoUsuario(atualizada.usuarioId, 'FILIACAO_ATIVA', {
    origem: opcoes.origemEvento ?? 'ASAAS',
    descricao: `Filiação ${numeroFiliacao} ativa até ${atualizada.vigenteAte
      .toISOString()
      .slice(0, 10)}`,
  });
  return atualizada;
}

/** Encerra uma filiação (vencida/cancelada/suspensa). Reflete no sync. */
export async function encerrarFiliacao(
  filiacao: FiliacaoLiga,
  status: 'vencida' | 'cancelada' | 'suspensa',
  origemEvento = 'ASAAS'
): Promise<FiliacaoLiga> {
  const atualizada = await prisma.filiacaoLiga.update({
    where: { id: filiacao.id },
    data: { status },
  });
  await refletirFiliacaoNoSync(atualizada);
  await revogarPremiumFiliacao(atualizada.usuarioId);
  await registrarEventoUsuario(atualizada.usuarioId, 'FILIACAO_ENCERRADA', {
    origem: origemEvento,
    descricao: `Filiação ${filiacao.numeroFiliacao ?? ''} ${status}`.trim(),
  });
  return atualizada;
}

/**
 * Cria uma filiação ATIVA manualmente pelo backoffice (admin promove um usuário
 * a filiado, sem passar pelo Asaas). Atribui número, reflete no sync e registra
 * na timeline. `vigenteAte` padrão = hoje + {@link MESES_VINCULO}.
 */
export async function criarFiliacaoManual(opts: {
  usuarioId: string;
  nomeCompleto: string;
  cpf: string;
  vigenteAte?: Date;
  documentacaoCompleta?: boolean;
}): Promise<FiliacaoLiga> {
  const vigente = opts.vigenteAte ?? adicionarMeses(new Date(), MESES_VINCULO);
  const criada = await prisma.filiacaoLiga.create({
    data: {
      usuarioId: opts.usuarioId,
      origem: 'MANUAL',
      status: 'ativa',
      nomeCompleto: opts.nomeCompleto,
      cpf: opts.cpf,
      valorCentavos: 0,
      documentacaoCompleta: opts.documentacaoCompleta ?? false,
      vigenteAte: vigente,
      numeroFiliacao: await gerarNumeroFiliacao(),
    },
  });
  await refletirFiliacaoNoSync(criada);
  await concederPremiumFiliacao(criada.usuarioId);
  try {
    await garantirCertificadoNoAcervo(criada, { regenerar: true });
  } catch {
    /* geração do certificado é best-effort */
  }
  await registrarEventoUsuario(opts.usuarioId, 'FILIACAO_ATIVA', {
    origem: 'ADMIN',
    descricao: `Filiado manualmente (nº ${criada.numeroFiliacao})`,
  });
  return criada;
}

/** Endereço do filiado (snapshot opcional) usado ao abrir a filiação. */
export interface EnderecoFiliacao {
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
}

/** Dados do filiado informados ao abrir a assinatura (todos opcionais além do nome). */
export interface DadosFiliacao {
  nomeCompleto: string;
  dataNascimento?: string | null;
  endereco?: EnderecoFiliacao | null;
  docTipo?: string | null;
  docArquivoId?: string | null;
}

/** Vencimento da 1ª cobrança da assinatura: hoje + N dias (YYYY-MM-DD). */
function vencimentoEmDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Abre (ou reaproveita) a ASSINATURA ANUAL de filiação no Asaas para um usuário e
 * devolve o checkout (`invoiceUrl`). É o núcleo compartilhado entre o app
 * (POST /app/filiacao) e o backoffice (atendimento gera a fatura e compartilha o
 * link de pagamento). A confirmação/ativação acontece no webhook do Asaas —
 * idêntica para os dois caminhos.
 *
 * - Reaproveita filiação vigente (devolve a atual) ou pendente com checkout aberto
 *   (evita duplicar assinatura no Asaas).
 * - `origem` grava a procedência na FiliacaoLiga (padrão do schema: ASAAS para o
 *   app; passe 'BACKOFFICE' no atendimento). `origemEvento` rotula a timeline.
 * - `valorCentavos` sobrescreve o preço da anuidade (ex.: desconto negociado no
 *   atendimento); ausente usa o configurado na liga.
 */
export async function abrirAssinaturaFiliacao(opts: {
  usuarioId: string;
  dados: DadosFiliacao;
  valorCentavos?: number;
  origem?: string;
  origemEvento?: string;
}): Promise<{ filiacao: FiliacaoLiga; invoiceUrl: string | null }> {
  const { usuarioId, dados } = opts;
  const origemEvento = opts.origemEvento ?? 'ASAAS';
  const config = await resolverConfigFiliacao();
  if (!config.ativo) throw invalido('filiacao_indisponivel');
  const valorCentavos = opts.valorCentavos ?? config.valorCentavos;

  const usuario = await prisma.usuarioApp.findUnique({ where: { id: usuarioId } });
  if (!usuario || !usuario.ativo) throw naoAutorizado();
  if (!usuario.celular) throw invalido('celular_requerido');

  // Já filiado e vigente → não cobra de novo; devolve a filiação atual.
  const vigente = await prisma.filiacaoLiga.findFirst({
    where: { usuarioId: usuario.id, status: 'ativa' },
    orderBy: { criadoEm: 'desc' },
  });
  if (vigente) return { filiacao: vigente, invoiceUrl: vigente.invoiceUrl };

  // Pendente de pagamento com checkout aberto → reaproveita (evita duplicar
  // assinatura no Asaas se o fluxo for retomado).
  const pendente = await prisma.filiacaoLiga.findFirst({
    where: { usuarioId: usuario.id, status: 'pendente_pagamento' },
    orderBy: { criadoEm: 'desc' },
  });
  if (pendente?.invoiceUrl && pendente.asaasSubscriptionId) {
    return { filiacao: pendente, invoiceUrl: pendente.invoiceUrl };
  }

  // Garante o cliente no Asaas (reaproveita o do despachante, se existir).
  let asaasCustomerId = usuario.asaasCustomerId;
  if (!asaasCustomerId) {
    const cliente = await criarCliente({
      name: usuario.nome,
      cpfCnpj: usuario.cpf,
      email: usuario.email,
      mobilePhone: usuario.celular,
    });
    asaasCustomerId = cliente.id;
    await prisma.usuarioApp.update({ where: { id: usuario.id }, data: { asaasCustomerId } });
  }

  // Cria a filiação (pendente) antes da assinatura, para usar o id como
  // externalReference e reconciliar no webhook. vigenteAte é placeholder; a
  // vigência real é definida na ativação (pagamento confirmado).
  const endereco = dados.endereco ?? undefined;
  let filiacao =
    pendente ??
    (await prisma.filiacaoLiga.create({
      data: {
        usuarioId: usuario.id,
        ...(opts.origem ? { origem: opts.origem } : {}),
        nomeCompleto: dados.nomeCompleto,
        cpf: usuario.cpf,
        dataNascimento: dados.dataNascimento ?? null,
        cep: endereco?.cep ?? null,
        logradouro: endereco?.logradouro ?? null,
        numero: endereco?.numero ?? null,
        complemento: endereco?.complemento ?? null,
        bairro: endereco?.bairro ?? null,
        cidade: endereco?.cidade ?? null,
        uf: endereco?.uf ?? null,
        docTipo: dados.docTipo ?? null,
        docArquivoId: dados.docArquivoId ?? null,
        documentacaoCompleta: Boolean(dados.docArquivoId),
        valorCentavos,
        vigenteAte: new Date(),
      },
    }));

  const assinatura = await criarAssinatura({
    customer: asaasCustomerId,
    value: valorCentavos / 100,
    description: `Filiação anual — ${config.nomeLiga}`,
    externalReference: filiacao.id,
    nextDueDate: vencimentoEmDias(3),
    cycle: 'YEARLY',
  });

  // A assinatura gera a 1ª cobrança; o checkout vem no invoiceUrl dela.
  const cobrancas = await cobrancasDaAssinatura(assinatura.id);
  const invoiceUrl = cobrancas[0]?.invoiceUrl ?? null;

  filiacao = await prisma.filiacaoLiga.update({
    where: { id: filiacao.id },
    data: {
      asaasSubscriptionId: assinatura.id,
      invoiceUrl,
      // Mantém/atualiza os dados informados nesta tentativa.
      nomeCompleto: dados.nomeCompleto,
      dataNascimento: dados.dataNascimento ?? filiacao.dataNascimento,
      cep: endereco?.cep ?? filiacao.cep,
      logradouro: endereco?.logradouro ?? filiacao.logradouro,
      numero: endereco?.numero ?? filiacao.numero,
      complemento: endereco?.complemento ?? filiacao.complemento,
      bairro: endereco?.bairro ?? filiacao.bairro,
      cidade: endereco?.cidade ?? filiacao.cidade,
      uf: endereco?.uf ?? filiacao.uf,
      docTipo: dados.docTipo ?? filiacao.docTipo,
      docArquivoId: dados.docArquivoId ?? filiacao.docArquivoId,
      documentacaoCompleta: filiacao.documentacaoCompleta || Boolean(dados.docArquivoId),
      valorCentavos,
    },
  });

  await refletirFiliacaoNoSync(filiacao);
  await registrarEventoUsuario(usuario.id, 'FILIACAO_SOLICITADA', {
    origem: origemEvento,
    descricao: `Solicitou filiação à liga (R$ ${(valorCentavos / 100).toFixed(2)})`,
  });

  return { filiacao, invoiceUrl };
}

/** Prisma → camelCase consumido pelo app e pelo backoffice. */
export function apresentarFiliacao(f: FiliacaoLiga) {
  return {
    id: f.id,
    numeroFiliacao: f.numeroFiliacao,
    status: f.status,
    origem: f.origem,
    nomeCompleto: f.nomeCompleto,
    cpf: f.cpf,
    dataNascimento: f.dataNascimento,
    endereco: {
      cep: f.cep,
      logradouro: f.logradouro,
      numero: f.numero,
      complemento: f.complemento,
      bairro: f.bairro,
      cidade: f.cidade,
      uf: f.uf,
    },
    docTipo: f.docTipo,
    documentacaoCompleta: f.documentacaoCompleta,
    valorCentavos: f.valorCentavos,
    invoiceUrl: f.invoiceUrl,
    vigenteAte: f.vigenteAte.toISOString(),
    criadoEm: f.criadoEm.toISOString(),
    atualizadoEm: f.atualizadoEm.toISOString(),
  };
}
