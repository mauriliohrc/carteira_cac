import type { FastifyInstance } from 'fastify';
import type { Prisma, Campanha } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { naoEncontrado, conflito } from '../http/erros.js';
import { estaConectado } from '../whatsapp/cliente.js';
import { canonicalCampanha } from '../whatsapp/campanha.js';

/**
 * Campanhas de outreach (lista consentida). Cria a campanha com 3 mensagens +
 * intervalo, monta os alvos a partir dos leads de um segmento, e liga/pausa.
 * O envio em si é feito pelo worker em whatsapp/campanha.ts.
 */

function campanhaBase(c: Campanha) {
  return {
    id: c.id,
    nome: c.nome,
    intervaloMin: c.intervaloMin,
    status: c.status,
    ultimoEnvioEm: c.ultimoEnvioEm,
    criadoEm: c.criadoEm,
  };
}

async function contagens(campanhaId: string) {
  const g = await prisma.campanhaAlvo.groupBy({ by: ['etapa'], where: { campanhaId }, _count: { _all: true } });
  const m: Record<string, number> = {};
  for (const x of g) m[x.etapa] = x._count._all;
  const total = Object.values(m).reduce((a, b) => a + b, 0);
  return {
    total,
    pendente: m.PENDENTE ?? 0,
    enviada1: m.ENVIADA1 ?? 0,
    enviada2: m.ENVIADA2 ?? 0,
    concluido: m.CONCLUIDO ?? 0,
    encerrado: m.ENCERRADO ?? 0,
    erro: m.ERRO ?? 0,
  };
}

export async function rotasWhatsCampanha(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  app.get('/api/admin/whatsapp/growth/campanhas', async () => {
    const campanhas = await prisma.campanha.findMany({ orderBy: { criadoEm: 'desc' } });
    const comContagem = [];
    for (const c of campanhas) comContagem.push({ ...campanhaBase(c), contagens: await contagens(c.id) });
    return { campanhas: comContagem, conectado: estaConectado() };
  });

  app.post('/api/admin/whatsapp/growth/campanhas', async (req) => {
    const b = (req.body ?? {}) as {
      nome?: string;
      msg1?: string;
      msg2?: string;
      msg3?: string;
      intervaloMin?: number;
      segmento?: string;
      leadIds?: string[];
    };
    const msg1 = (b.msg1 ?? '').trim();
    const msg2 = (b.msg2 ?? '').trim();
    const msg3 = (b.msg3 ?? '').trim();
    if (!msg1 || !msg2 || !msg3) throw conflito('Preencha as 3 mensagens.');
    const intervaloMin = Math.min(1440, Math.max(1, Number(b.intervaloMin) || 10));

    // Alvos: leads selecionados individualmente têm prioridade; senão, segmento.
    let leads: { numero: string | null; nome: string | null }[];
    if (Array.isArray(b.leadIds) && b.leadIds.length) {
      const ids = b.leadIds.slice(0, 5000);
      leads = await prisma.leadGrupo.findMany({
        where: { id: { in: ids }, NOT: { numero: null } },
        select: { numero: true, nome: true },
      });
    } else {
      const seg = b.segmento === 'convertidos' || b.segmento === 'nao-convertidos' ? b.segmento : 'com-numero';
      const where: Prisma.LeadGrupoWhereInput = { NOT: { numero: null } };
      if (seg === 'convertidos') where.convertido = true;
      if (seg === 'nao-convertidos') where.convertido = false;
      leads = await prisma.leadGrupo.findMany({ where, select: { numero: true, nome: true } });
    }

    const porNumero = new Map<string, string | null>();
    for (const l of leads) {
      const n = canonicalCampanha(l.numero as string);
      if (n && !porNumero.has(n)) porNumero.set(n, l.nome);
    }
    if (!porNumero.size) throw conflito('Nenhum lead com número nesse segmento.');

    const campanha = await prisma.campanha.create({
      data: { nome: b.nome?.trim() || null, msg1, msg2, msg3, intervaloMin, status: 'RASCUNHO' },
    });
    await prisma.campanhaAlvo.createMany({
      data: [...porNumero].map(([numero, nome]) => ({ campanhaId: campanha.id, numero, nome })),
      skipDuplicates: true,
    });
    return { campanha: campanhaBase(campanha), contagens: await contagens(campanha.id) };
  });

  app.post('/api/admin/whatsapp/growth/campanhas/:id/status', async (req) => {
    const { id } = req.params as { id: string };
    const { status } = (req.body ?? {}) as { status?: string };
    if (status !== 'ATIVA' && status !== 'PAUSADA') throw conflito('Status inválido.');
    const c = await prisma.campanha.findUnique({ where: { id } });
    if (!c) throw naoEncontrado('Campanha não encontrada');
    if (status === 'ATIVA' && !estaConectado()) throw conflito('WhatsApp não conectado');
    const campanha = await prisma.campanha.update({ where: { id }, data: { status } });
    return { campanha: campanhaBase(campanha), contagens: await contagens(id) };
  });

  app.delete('/api/admin/whatsapp/growth/campanhas/:id', async (req) => {
    const { id } = req.params as { id: string };
    await prisma.campanha.delete({ where: { id } }).catch(() => {});
    return { ok: true };
  });
}
