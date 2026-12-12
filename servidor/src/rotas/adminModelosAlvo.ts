import type { FastifyInstance } from 'fastify';
import type { ModeloAlvo } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { criarModeloAlvoSchema, atualizarModeloAlvoSchema } from '../dominio/validacao.js';
import { naoEncontrado } from '../http/erros.js';
import { exigirAdmin } from '../http/guardas.js';

/**
 * CRUD do CATÁLOGO DE MODELOS DE ALVO (backoffice). Um modelo guarda a geometria
 * das zonas (pontuação/punição) desenhada sobre uma foto de referência; a
 * modalidade aponta pra cá e a execução pontua por geometria. `zonas` e
 * `bordaPontos` viajam como objeto na API e ficam como JSON no banco.
 */
type ModeloComContagem = ModeloAlvo & { _count?: { modalidades?: number } };

function parseJson<T>(txt: string | null, fallback: T): T {
  if (!txt) return fallback;
  try {
    return JSON.parse(txt) as T;
  } catch {
    return fallback;
  }
}

export function apresentarModeloAlvo(m: ModeloComContagem) {
  return {
    id: m.id,
    nome: m.nome,
    descricao: m.descricao,
    referenciaUrl: m.referenciaUrl,
    larguraMm: m.larguraMm,
    alturaMm: m.alturaMm,
    bordaPontos: parseJson<{ x: number; y: number }[] | null>(m.bordaPontos, null),
    bordaRaioCanto: m.bordaRaioCanto,
    regraLinha: m.regraLinha,
    zonas: parseJson<unknown[]>(m.zonas, []),
    ativo: m.ativo,
    criadoEm: m.criadoEm.toISOString(),
    atualizadoEm: m.atualizadoEm.toISOString(),
    totalModalidades: m._count?.modalidades ?? 0,
  };
}

export async function rotasAdminModelosAlvo(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  const comContagem = { _count: { select: { modalidades: true } } } as const;

  async function achar(id: string) {
    const m = await prisma.modeloAlvo.findUnique({ where: { id }, include: comContagem });
    if (!m) throw naoEncontrado('Modelo de alvo não encontrado');
    return m;
  }

  app.get('/api/admin/modelos-alvo', async () => {
    const modelos = await prisma.modeloAlvo.findMany({
      orderBy: { criadoEm: 'desc' },
      include: comContagem,
    });
    return { modelos: modelos.map(apresentarModeloAlvo) };
  });

  app.get('/api/admin/modelos-alvo/:id', async (req) => {
    const { id } = req.params as { id: string };
    const m = await achar(id);
    return { modelo: apresentarModeloAlvo(m) };
  });

  app.post('/api/admin/modelos-alvo', async (req, reply) => {
    const d = criarModeloAlvoSchema.parse(req.body);
    const modelo = await prisma.modeloAlvo.create({
      data: {
        nome: d.nome,
        descricao: d.descricao ?? null,
        referenciaUrl: d.referenciaUrl ?? null,
        larguraMm: d.larguraMm ?? null,
        alturaMm: d.alturaMm ?? null,
        bordaPontos: d.bordaPontos ? JSON.stringify(d.bordaPontos) : null,
        bordaRaioCanto: d.bordaRaioCanto ?? null,
        regraLinha: d.regraLinha ?? 'MAIOR',
        zonas: JSON.stringify(d.zonas ?? []),
        ativo: d.ativo ?? true,
      },
      include: comContagem,
    });
    reply.code(201);
    return { modelo: apresentarModeloAlvo(modelo) };
  });

  app.patch('/api/admin/modelos-alvo/:id', async (req) => {
    const { id } = req.params as { id: string };
    await achar(id);
    const d = atualizarModeloAlvoSchema.parse(req.body);
    const modelo = await prisma.modeloAlvo.update({
      where: { id },
      data: {
        ...(d.nome !== undefined ? { nome: d.nome } : {}),
        ...(d.descricao !== undefined ? { descricao: d.descricao } : {}),
        ...(d.referenciaUrl !== undefined ? { referenciaUrl: d.referenciaUrl } : {}),
        ...(d.larguraMm !== undefined ? { larguraMm: d.larguraMm } : {}),
        ...(d.alturaMm !== undefined ? { alturaMm: d.alturaMm } : {}),
        ...(d.bordaPontos !== undefined
          ? { bordaPontos: d.bordaPontos ? JSON.stringify(d.bordaPontos) : null }
          : {}),
        ...(d.bordaRaioCanto !== undefined ? { bordaRaioCanto: d.bordaRaioCanto } : {}),
        ...(d.regraLinha !== undefined ? { regraLinha: d.regraLinha } : {}),
        ...(d.zonas !== undefined ? { zonas: JSON.stringify(d.zonas) } : {}),
        ...(d.ativo !== undefined ? { ativo: d.ativo } : {}),
      },
      include: comContagem,
    });
    return { modelo: apresentarModeloAlvo(modelo) };
  });

  app.delete('/api/admin/modelos-alvo/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await achar(id);
    // modeloAlvoId na modalidade é SET NULL — apagar não quebra modalidades.
    await prisma.modeloAlvo.delete({ where: { id } });
    reply.code(204);
    return null;
  });
}
