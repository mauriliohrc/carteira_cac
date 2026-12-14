// Leitura da auditoria do backoffice (ações dos admins). Só SUPER_ADMIN vê.
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';

export async function rotasAuditoriaAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin(['SUPER_ADMIN']));

  app.get('/api/admin/auditoria', async (req) => {
    const q = req.query as {
      metodo?: string;
      adminId?: string;
      busca?: string;
      pagina?: string;
      limite?: string;
    };
    const pagina = Math.max(1, Number(q.pagina) || 1);
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 40));

    const where: Prisma.LogAuditoriaWhereInput = {};
    if (q.metodo && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(q.metodo)) where.metodo = q.metodo;
    if (q.adminId) where.adminId = q.adminId;
    const busca = (q.busca ?? '').trim();
    if (busca) {
      where.OR = [
        { rota: { contains: busca } },
        { adminNome: { contains: busca } },
        { adminEmail: { contains: busca } },
        { corpo: { contains: busca } },
      ];
    }

    const [total, logs] = await Promise.all([
      prisma.logAuditoria.count({ where }),
      prisma.logAuditoria.findMany({
        where,
        orderBy: { criadoEm: 'desc' },
        skip: (pagina - 1) * limite,
        take: limite,
      }),
    ]);

    return {
      logs,
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    };
  });
}
