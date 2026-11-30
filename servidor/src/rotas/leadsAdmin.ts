import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { conflito, naoEncontrado, invalido } from '../http/erros.js';
import { JANELA_ONLINE_MIN } from '../dominio/tipos.js';

// ============================================================================
// Backoffice de LEADS — oportunidades que NÃO converteram.
//
// Um lead é um usuário que demonstrou intenção de compra e parou no meio:
//   PROCESSO — abriu um processo do despachante e não pagou (status INICIAL).
//   LIGA     — pediu a filiação à liga e segue pendente de pagamento (e ainda
//              não é filiado ativo).
//   PREMIUM  — tentou assinar o Premium (evento ASSINATURA_TENTATIVA) e não
//              concluiu (não é premium nem tem assinatura ativa).
//
// Os leads são detectados automaticamente dentro do período escolhido e
// semeados na coluna de ENTRADA do quadro (kanban). Daí o operador arrasta cada
// card pelas colunas até uma coluna final (SUCESSO ou PERDIDO). O par
// (usuário, origem, referência) é único: mover um lead NÃO o recria, e um lead
// já posicionado nunca volta para a ENTRADA numa redetecção.
// ============================================================================

const PERIODOS: Record<string, number> = { '7': 7, '15': 15, '30': 30, '60': 60 };
const ORIGENS = ['PROCESSO', 'LIGA', 'PREMIUM'] as const;
type Origem = (typeof ORIGENS)[number];

function online(ultimoAcessoEm: Date | null): boolean {
  if (!ultimoAcessoEm) return false;
  return Date.now() - ultimoAcessoEm.getTime() < JANELA_ONLINE_MIN * 60_000;
}

// Colunas padrão criadas na primeira abertura do quadro.
const COLUNAS_PADRAO = [
  { titulo: 'Novos', tipo: 'ENTRADA', cor: '#5b8def', ordem: 0 },
  { titulo: 'Em contato', tipo: 'NORMAL', cor: '#c99a2e', ordem: 10 },
  { titulo: 'Negociando', tipo: 'NORMAL', cor: '#8b5cf6', ordem: 20 },
  { titulo: 'Sucesso', tipo: 'SUCESSO', cor: '#30a46c', ordem: 9000 },
  { titulo: 'Perdido', tipo: 'PERDIDO', cor: '#d0585a', ordem: 9001 },
];

/** Garante que o quadro tenha ao menos as colunas padrão (idempotente). */
async function garantirColunas() {
  const total = await prisma.leadColuna.count();
  if (total > 0) return;
  await prisma.leadColuna.createMany({ data: COLUNAS_PADRAO });
}

/** A coluna de ENTRADA (onde entram os leads detectados). Cria se faltar. */
async function colunaEntrada() {
  let c = await prisma.leadColuna.findFirst({ where: { tipo: 'ENTRADA' }, orderBy: { ordem: 'asc' } });
  if (!c) {
    c = await prisma.leadColuna.create({
      data: { titulo: 'Novos', tipo: 'ENTRADA', cor: '#5b8def', ordem: 0 },
    });
  }
  return c;
}

interface Candidato {
  usuarioId: string;
  origem: Origem;
  referenciaId: string;
  titulo: string;
  valorCentavos: number | null;
  sinalEm: Date;
}

/**
 * Varre os três sinais de intenção e devolve os candidatos a lead dentro do
 * período (desde `desde`), já desduplicados por (usuário, origem, referência).
 */
async function detectarCandidatos(desde: Date | null): Promise<Candidato[]> {
  const candidatos: Candidato[] = [];

  // ---- PROCESSO: parado no pagamento (qualquer status de papel INICIAL) ----
  const statusIniciais = await prisma.statusProcessoDespachante.findMany({
    where: { papel: 'INICIAL' },
    select: { codigo: true },
  });
  const codigosIniciais = statusIniciais.map((s) => s.codigo);
  if (codigosIniciais.length === 0) codigosIniciais.push('aguardando_pagamento');

  const servicos = await prisma.servicoDespachante.findMany({ select: { codigo: true, nome: true } });
  const nomeServico = new Map(servicos.map((s) => [s.codigo, s.nome]));

  const processos = await prisma.processoDespachante.findMany({
    where: { status: { in: codigosIniciais }, ...(desde ? { criadoEm: { gte: desde } } : {}) },
    select: { id: true, usuarioId: true, tipoServico: true, armaNome: true, valorCentavos: true, criadoEm: true },
    orderBy: { criadoEm: 'desc' },
  });
  for (const p of processos) {
    const nome = nomeServico.get(p.tipoServico) ?? p.tipoServico;
    candidatos.push({
      usuarioId: p.usuarioId,
      origem: 'PROCESSO',
      referenciaId: p.id,
      titulo: p.armaNome ? `${nome} — ${p.armaNome}` : nome,
      valorCentavos: p.valorCentavos,
      sinalEm: p.criadoEm,
    });
  }

  // ---- LIGA: filiação pendente de pagamento, sem vínculo ativo ----
  const filiacoesPendentes = await prisma.filiacaoLiga.findMany({
    where: { status: 'pendente_pagamento', ...(desde ? { criadoEm: { gte: desde } } : {}) },
    select: { id: true, usuarioId: true, valorCentavos: true, criadoEm: true },
    orderBy: { criadoEm: 'desc' },
  });
  if (filiacoesPendentes.length > 0) {
    const ids = [...new Set(filiacoesPendentes.map((f) => f.usuarioId))];
    const ativas = await prisma.filiacaoLiga.findMany({
      where: { usuarioId: { in: ids }, status: 'ativa' },
      select: { usuarioId: true },
    });
    const temAtiva = new Set(ativas.map((f) => f.usuarioId));
    for (const f of filiacoesPendentes) {
      if (temAtiva.has(f.usuarioId)) continue; // já é filiado — não é lead
      candidatos.push({
        usuarioId: f.usuarioId,
        origem: 'LIGA',
        referenciaId: f.id,
        titulo: 'Filiação à liga',
        valorCentavos: f.valorCentavos,
        sinalEm: f.criadoEm,
      });
    }
  }

  // ---- PREMIUM: tentou assinar e não converteu ----
  const tentativas = await prisma.eventoUsuario.findMany({
    where: { tipo: 'ASSINATURA_TENTATIVA', ...(desde ? { criadoEm: { gte: desde } } : {}) },
    select: { usuarioId: true, descricao: true, criadoEm: true },
    orderBy: { criadoEm: 'desc' },
  });
  if (tentativas.length > 0) {
    // Um lead Premium por usuário (a tentativa mais recente).
    const porUsuario = new Map<string, { descricao: string | null; criadoEm: Date }>();
    for (const t of tentativas) {
      if (!porUsuario.has(t.usuarioId)) porUsuario.set(t.usuarioId, { descricao: t.descricao, criadoEm: t.criadoEm });
    }
    const ids = [...porUsuario.keys()];
    // Exclui quem já é premium (campo do usuário) ou tem assinatura ativa/em graça.
    const usuarios = await prisma.usuarioApp.findMany({
      where: { id: { in: ids } },
      select: { id: true, premium: true },
    });
    const premiumPorApp = new Set(usuarios.filter((u) => u.premium).map((u) => u.id));
    const assinaturasVivas = await prisma.assinaturaApp.findMany({
      where: { usuarioId: { in: ids }, status: { in: ['ATIVA', 'EM_GRACA'] } },
      select: { usuarioId: true },
    });
    const temAssinatura = new Set(assinaturasVivas.map((a) => a.usuarioId!).filter(Boolean));
    for (const [usuarioId, t] of porUsuario) {
      if (premiumPorApp.has(usuarioId) || temAssinatura.has(usuarioId)) continue;
      candidatos.push({
        usuarioId,
        origem: 'PREMIUM',
        referenciaId: usuarioId, // 1 lead Premium por usuário
        titulo: t.descricao || 'Tentativa de assinatura Premium',
        valorCentavos: null,
        sinalEm: t.criadoEm,
      });
    }
  }

  return candidatos;
}

/**
 * Conta os leads (candidatos não convertidos) por origem — usado pelo dashboard.
 * Somente leitura: não semeia nada no quadro. Mesma contagem do resumo de /leads.
 */
export async function contarLeadsPorOrigem(desde: Date | null): Promise<Record<Origem, number>> {
  const candidatos = await detectarCandidatos(desde);
  const resumo: Record<Origem, number> = { PROCESSO: 0, LIGA: 0, PREMIUM: 0 };
  for (const c of candidatos) resumo[c.origem]++;
  return resumo;
}

/** Cria no quadro (coluna de ENTRADA) os candidatos que ainda não têm card. */
async function semearNovos(candidatos: Candidato[]) {
  if (candidatos.length === 0) return;
  const existentes = await prisma.lead.findMany({
    where: { OR: candidatos.map((c) => ({ usuarioId: c.usuarioId, origem: c.origem, referenciaId: c.referenciaId })) },
    select: { usuarioId: true, origem: true, referenciaId: true },
  });
  const chave = (c: { usuarioId: string; origem: string; referenciaId: string }) =>
    `${c.usuarioId}|${c.origem}|${c.referenciaId}`;
  const jaExiste = new Set(existentes.map(chave));
  const novos = candidatos.filter((c) => !jaExiste.has(chave(c)));
  if (novos.length === 0) return;
  const entrada = await colunaEntrada();
  await prisma.lead.createMany({
    data: novos.map((c) => ({
      usuarioId: c.usuarioId,
      origem: c.origem,
      referenciaId: c.referenciaId,
      colunaId: entrada.id,
      titulo: c.titulo.slice(0, 180),
      valorCentavos: c.valorCentavos,
      sinalEm: c.sinalEm,
    })),
    skipDuplicates: true,
  });
}

const INCLUDE_USUARIO = {
  usuario: {
    include: {
      vinculos: { include: { entidade: { select: { id: true, nome: true } } } },
      dispositivos: { where: { ativo: true }, select: { plataforma: true } },
    },
  },
} satisfies Prisma.LeadInclude;

type LeadComUsuario = Prisma.LeadGetPayload<{ include: typeof INCLUDE_USUARIO }>;

function mapLead(l: LeadComUsuario) {
  const u = l.usuario;
  return {
    id: l.id,
    origem: l.origem,
    referenciaId: l.referenciaId,
    colunaId: l.colunaId,
    titulo: l.titulo,
    valorCentavos: l.valorCentavos,
    observacao: l.observacao,
    ordem: l.ordem,
    sinalEm: l.sinalEm,
    movidoEm: l.movidoEm,
    criadoEm: l.criadoEm,
    usuario: {
      id: u.id,
      nome: u.nome,
      email: u.email,
      cpf: u.cpf,
      celular: u.celular,
      premium: u.premium,
      premiumTipo: u.premiumTipo,
      entidades: u.vinculos.map((v) => ({ id: v.entidade.id, nome: v.entidade.nome })),
      plataformas: [...new Set(u.dispositivos.map((d) => d.plataforma))],
      ultimoAcessoEm: u.ultimoAcessoEm,
      online: online(u.ultimoAcessoEm),
      criadoEm: u.criadoEm,
    },
  };
}

const colunaSchema = z.object({
  titulo: z.string().trim().min(1).max(60),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const patchColunaSchema = z.object({
  titulo: z.string().trim().min(1).max(60).optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  ordem: z.number().int().optional(),
});

const patchLeadSchema = z.object({
  colunaId: z.string().optional(),
  ordem: z.number().int().optional(),
  observacao: z.string().max(2000).nullish(),
});

export async function rotasLeadsAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  // Quadro completo: detecta os leads do período, semeia os novos e devolve
  // colunas + cards (filtrados por período e origem).
  app.get('/api/admin/leads', async (req) => {
    const q = req.query as { periodo?: string; origem?: string };
    const dias = q.periodo && q.periodo in PERIODOS ? PERIODOS[q.periodo]! : null; // null = tudo
    const desde = dias ? new Date(Date.now() - dias * 86_400_000) : null;
    const origem = q.origem && (ORIGENS as readonly string[]).includes(q.origem) ? (q.origem as Origem) : null;

    await garantirColunas();
    const candidatos = await detectarCandidatos(desde);
    await semearNovos(candidatos);

    const colunas = await prisma.leadColuna.findMany({ orderBy: [{ ordem: 'asc' }, { criadoEm: 'asc' }] });

    const where: Prisma.LeadWhereInput = {};
    if (desde) where.sinalEm = { gte: desde };
    if (origem) where.origem = origem;
    const leads = await prisma.lead.findMany({
      where,
      orderBy: [{ ordem: 'asc' }, { sinalEm: 'desc' }],
      include: INCLUDE_USUARIO,
    });

    // Resumo por origem (sobre os candidatos do período) para os cards do topo.
    const resumo = { PROCESSO: 0, LIGA: 0, PREMIUM: 0 };
    for (const c of candidatos) resumo[c.origem]++;

    return { colunas, leads: leads.map(mapLead), resumo, total: leads.length };
  });

  // ---- Colunas (kanban) ----
  app.post('/api/admin/leads/colunas', async (req) => {
    const dados = colunaSchema.parse(req.body);
    // Nova coluna NORMAL entra antes das finais (que ficam em ordem >= 9000).
    const maxNormal = await prisma.leadColuna.aggregate({
      _max: { ordem: true },
      where: { tipo: { in: ['ENTRADA', 'NORMAL'] } },
    });
    const ordem = (maxNormal._max.ordem ?? 0) + 10;
    const coluna = await prisma.leadColuna.create({
      data: { titulo: dados.titulo, cor: dados.cor ?? '#5b8def', tipo: 'NORMAL', ordem },
    });
    return coluna;
  });

  app.patch('/api/admin/leads/colunas/:id', async (req) => {
    const { id } = req.params as { id: string };
    const dados = patchColunaSchema.parse(req.body);
    const existe = await prisma.leadColuna.findUnique({ where: { id } });
    if (!existe) throw naoEncontrado('Coluna não encontrada');
    const coluna = await prisma.leadColuna.update({
      where: { id },
      data: {
        ...(dados.titulo !== undefined ? { titulo: dados.titulo } : {}),
        ...(dados.cor !== undefined ? { cor: dados.cor } : {}),
        ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
      },
    });
    return coluna;
  });

  app.delete('/api/admin/leads/colunas/:id', async (req) => {
    const { id } = req.params as { id: string };
    const coluna = await prisma.leadColuna.findUnique({ where: { id } });
    if (!coluna) throw naoEncontrado('Coluna não encontrada');
    if (coluna.tipo !== 'NORMAL') throw conflito('Colunas de entrada e finais não podem ser excluídas');
    // Devolve os cards desta coluna para a ENTRADA antes de remover.
    const entrada = await colunaEntrada();
    await prisma.lead.updateMany({ where: { colunaId: id }, data: { colunaId: entrada.id } });
    await prisma.leadColuna.delete({ where: { id } });
    return { ok: true };
  });

  // ---- Lead (card) ----
  app.patch('/api/admin/leads/:id', async (req) => {
    const { id } = req.params as { id: string };
    const dados = patchLeadSchema.parse(req.body);
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead) throw naoEncontrado('Lead não encontrado');
    let moveu = false;
    if (dados.colunaId !== undefined && dados.colunaId !== lead.colunaId) {
      const destino = await prisma.leadColuna.findUnique({ where: { id: dados.colunaId } });
      if (!destino) throw invalido('Coluna de destino inválida');
      moveu = true;
    }
    const atualizado = await prisma.lead.update({
      where: { id },
      data: {
        ...(dados.colunaId !== undefined ? { colunaId: dados.colunaId } : {}),
        ...(dados.ordem !== undefined ? { ordem: dados.ordem } : {}),
        ...(dados.observacao !== undefined ? { observacao: dados.observacao ?? null } : {}),
        ...(moveu ? { movidoEm: new Date() } : {}),
      },
      include: INCLUDE_USUARIO,
    });
    return mapLead(atualizado);
  });

  app.delete('/api/admin/leads/:id', async (req) => {
    const { id } = req.params as { id: string };
    const existe = await prisma.lead.findUnique({ where: { id }, select: { id: true } });
    if (!existe) throw naoEncontrado('Lead não encontrado');
    await prisma.lead.delete({ where: { id } });
    return { ok: true };
  });
}
