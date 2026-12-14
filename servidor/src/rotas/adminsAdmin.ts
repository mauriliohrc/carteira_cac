// ============================================================================
// Gestão dos ADMINISTRADORES do backoffice (donos/operadores). Espelha o CRUD
// de usuários de entidade, mas só SUPER_ADMIN acessa, e com travas para não
// deixar o sistema sem administrador: ninguém se auto-desativa/exclui e sempre
// resta ao menos um SUPER_ADMIN ativo.
// ============================================================================
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { gerarHash } from '../auth/senha.js';
import { prisma } from '../db/cliente.js';
import { atualizarAdminSchema, criarAdminSchema } from '../dominio/validacao.js';
import { apresentarAdmin } from '../http/apresentadores.js';
import { conflito, invalido, naoEncontrado } from '../http/erros.js';
import { exigirAdmin } from '../http/guardas.js';

/** Garante que remover/rebaixar este admin não zere os SUPER_ADMIN ativos. */
async function exigirRestaOutroSuper(id: string) {
  const outros = await prisma.usuarioAdmin.count({
    where: { papel: 'SUPER_ADMIN', ativo: true, id: { not: id } },
  });
  if (outros === 0) throw invalido('Precisa haver ao menos um super admin ativo.');
}

export async function rotasAdminsAdmin(app: FastifyInstance) {
  // Só o super admin gerencia administradores do backoffice.
  app.addHook('preHandler', exigirAdmin(['SUPER_ADMIN']));

  // Lista todos os administradores (mais recentes primeiro).
  app.get('/api/admin/admins', async () => {
    const admins = await prisma.usuarioAdmin.findMany({ orderBy: { criadoEm: 'desc' } });
    return { admins: admins.map(apresentarAdmin) };
  });

  // Cria um novo administrador.
  app.post('/api/admin/admins', async (req, reply) => {
    const { senha, ...resto } = criarAdminSchema.parse(req.body);
    try {
      const a = await prisma.usuarioAdmin.create({
        data: { ...resto, senhaHash: await gerarHash(senha) },
      });
      reply.code(201);
      return { admin: apresentarAdmin(a) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflito('Já existe um administrador com este e-mail');
      }
      throw err;
    }
  });

  // Edita um administrador (nome, e-mail, papel, ativo, senha).
  app.patch('/api/admin/admins/:id', async (req) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.usuarioAdmin.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Administrador não encontrado');
    const { senha, ...resto } = atualizarAdminSchema.parse(req.body);

    // Evita lockout da própria conta.
    const souEu = req.usuario!.id === id;
    if (souEu && resto.ativo === false) throw invalido('Você não pode desativar a própria conta.');
    if (souEu && resto.papel && resto.papel !== 'SUPER_ADMIN') {
      throw invalido('Você não pode rebaixar o próprio papel.');
    }

    // Se a mudança desativa ou rebaixa um SUPER_ADMIN ativo, exige outro.
    const vaiDesativar = resto.ativo === false;
    const vaiRebaixar = resto.papel !== undefined && resto.papel !== 'SUPER_ADMIN';
    if ((vaiDesativar || vaiRebaixar) && atual.ativo && atual.papel === 'SUPER_ADMIN') {
      await exigirRestaOutroSuper(id);
    }

    const data: Record<string, unknown> = {};
    if (resto.nome !== undefined) data.nome = resto.nome;
    if (resto.email !== undefined) data.email = resto.email;
    if (resto.papel !== undefined) data.papel = resto.papel;
    if (resto.ativo !== undefined) data.ativo = resto.ativo;
    if (senha) data.senhaHash = await gerarHash(senha);

    try {
      const a = await prisma.usuarioAdmin.update({ where: { id }, data });
      return { admin: apresentarAdmin(a) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflito('Já existe um administrador com este e-mail');
      }
      throw err;
    }
  });

  // Exclui um administrador.
  app.delete('/api/admin/admins/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.usuarioAdmin.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Administrador não encontrado');
    if (req.usuario!.id === id) throw invalido('Você não pode excluir a própria conta.');
    if (atual.ativo && atual.papel === 'SUPER_ADMIN') await exigirRestaOutroSuper(id);
    await prisma.usuarioAdmin.delete({ where: { id } });
    reply.code(204);
    return null;
  });
}
