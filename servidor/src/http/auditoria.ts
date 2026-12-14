// ============================================================================
// AUDITORIA do backoffice: um hook global registra TODA ação que altera algo
// (POST/PATCH/PUT/DELETE em /api/admin/*) feita por um admin autenticado — sem
// precisar tocar em cada rota. O corpo é sanitizado (senhas/segredos ocultos) e
// truncado; nome/e-mail do autor são denormalizados para o registro sobreviver
// à exclusão da conta. Nunca derruba a requisição: falhas de auditoria são
// engolidas (o response já foi enviado quando o hook roda).
// ============================================================================
import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';

const METODOS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Chaves cujo valor nunca deve ir ao log (credenciais/segredos). */
const CHAVE_SENSIVEL = /senha|password|token|segredo|secret|authorization|hash|p12|p8|chavepix/i;
const MAX_CORPO = 4000;

/** Remove segredos e trunca strings/arrays grandes antes de guardar o corpo. */
function sanitizar(valor: unknown, prof = 0): unknown {
  if (valor == null || prof > 5) return valor;
  if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => sanitizar(v, prof + 1));
  if (typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      saida[k] = CHAVE_SENSIVEL.test(k) ? '«oculto»' : sanitizar(v, prof + 1);
    }
    return saida;
  }
  if (typeof valor === 'string' && valor.length > 500) return valor.slice(0, 500) + '…';
  return valor;
}

/** Cache id→{nome,email} para não consultar o banco a cada ação (process-wide). */
const cacheAdmin = new Map<string, { nome: string; email: string }>();

async function dadosDoAdmin(id: string): Promise<{ nome: string; email: string } | null> {
  const emCache = cacheAdmin.get(id);
  if (emCache) return emCache;
  const a = await prisma.usuarioAdmin.findUnique({
    where: { id },
    select: { nome: true, email: true },
  });
  if (a) cacheAdmin.set(id, a);
  return a;
}

/** Liga o hook de auditoria. Chamar ANTES de registrar as rotas. */
export function registrarAuditoria(app: FastifyInstance) {
  app.addHook('onResponse', async (req, reply) => {
    try {
      if (!METODOS.has(req.method)) return;
      const caminho = req.url.split('?')[0];
      if (!caminho.startsWith('/api/admin/')) return;
      // Só ações de admin autenticado (ignora login e tentativas sem sessão).
      const usuario = req.usuario;
      if (!usuario || usuario.escopo !== 'ADMIN') return;

      const dados = await dadosDoAdmin(usuario.id);

      let corpo: string | null = null;
      if (req.body && typeof req.body === 'object') {
        try {
          corpo = JSON.stringify(sanitizar(req.body)).slice(0, MAX_CORPO);
        } catch {
          corpo = null;
        }
      }

      await prisma.logAuditoria.create({
        data: {
          adminId: usuario.id,
          adminNome: dados?.nome ?? null,
          adminEmail: dados?.email ?? null,
          metodo: req.method,
          rota: caminho,
          corpo,
          status: reply.statusCode,
          ip: req.ip,
        },
      });
    } catch {
      // Auditoria é best-effort: jamais afeta a resposta já enviada.
    }
  });
}
