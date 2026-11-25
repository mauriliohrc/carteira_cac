import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';

/**
 * Auditoria dos envios de e-mail (código de confirmação e reset de senha).
 * Filtrável por tipo (verificação/reset), status (OK/FALHOU/PULADO) e usuário.
 * Mostra o código enviado em texto claro, para o suporte diagnosticar quando o
 * e-mail não chega ao usuário.
 */
export async function rotasLogsEmailAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  app.get('/api/admin/logs-email', async (req) => {
    const q = req.query as {
      tipo?: string;
      status?: string;
      usuarioId?: string;
      pagina?: string;
      limite?: string;
    };
    const pagina = Math.max(1, Number(q.pagina) || 1);
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 30));

    const where: Prisma.LogEmailWhereInput = {};
    if (q.tipo === 'VERIFICACAO' || q.tipo === 'RESET') where.tipo = q.tipo;
    if (q.status === 'OK' || q.status === 'FALHOU' || q.status === 'PULADO') where.status = q.status;
    if (q.usuarioId) where.usuarioId = q.usuarioId;

    const [total, logs] = await Promise.all([
      prisma.logEmail.count({ where }),
      prisma.logEmail.findMany({
        where,
        orderBy: { criadoEm: 'desc' },
        skip: (pagina - 1) * limite,
        take: limite,
        include: { usuario: { select: { id: true, nome: true, email: true } } },
      }),
    ]);

    return {
      logs: logs.map((l) => ({
        id: l.id,
        tipo: l.tipo,
        destino: l.destino,
        assunto: l.assunto,
        codigo: l.codigo,
        expiraEm: l.expiraEm,
        status: l.status,
        erro: l.erro,
        criadoEm: l.criadoEm,
        usuario: l.usuario ? { id: l.usuario.id, nome: l.usuario.nome, email: l.usuario.email } : null,
      })),
      total,
      pagina,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    };
  });
}
