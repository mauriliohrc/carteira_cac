import { createHash, randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { ambiente } from '../../config/ambiente.js';
import { conferirSenha, gerarHash } from '../../auth/senha.js';
import { assinarTokenApp } from '../../auth/token.js';
import { prisma } from '../../db/cliente.js';
import { limitarTaxa } from '../../http/rateLimit.js';
import {
  alterarSenhaSchema,
  atualizarPerfilAppSchema,
  cadastroAppSchema,
  confirmarEmailSchema,
  enviarEmailSchema,
  esqueciSenhaSchema,
  loginSchema,
  redefinirSenhaSchema,
} from '../../dominio/validacao.js';
import { apresentarUsuarioApp } from '../../http/apresentadores.js';
import { conflito, naoAutorizado } from '../../http/erros.js';
import { exigirApp } from '../../http/guardas.js';
import {
  emailCodigoVerificacao,
  emailResetSenha,
  enviarEmail,
} from '../../integracoes/email.js';
import { dispararBoasVindas } from '../../whatsapp/automacoes.js';
import { registrarEventoUsuario } from '../../dominio/eventoUsuario.js';
import { registrarIndicacaoNoCadastro } from '../../dominio/crescimento.js';
import { registrarLogEmail } from '../../log/auditoriaEmail.js';

const VALIDADE_RESET_MS = 60 * 60 * 1000; // 1 hora
const VALIDADE_EMAIL_MS = 24 * 60 * 60 * 1000; // 24 horas
const MAX_TENTATIVAS = 5;

function hashCodigo(codigo: string): string {
  return createHash('sha256').update(codigo).digest('hex');
}

/** Código numérico de 6 dígitos (criptograficamente seguro). */
function gerarCodigo(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

interface LoggerLeve {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

/**
 * Gera (ou reaproveita) o código de verificação de e-mail e o envia. Usado tanto
 * no CADASTRO (disparo imediato, para o e-mail já estar a caminho quando o
 * usuário chega na tela de confirmação) quanto na rota /email/enviar.
 *
 * `forcar=false` reaproveita um código pendente ainda válido (não reenvia à toa);
 * `forcar=true` sempre gera um novo (reenvio manual). Lança em falha de SMTP
 * (quem chama decide se trata como 500 ou engole como best-effort).
 */
async function gerarEnviarCodigoEmail(
  usuario: { id: string; email: string; emailVerificado: boolean },
  opcoes: { forcar?: boolean; log?: LoggerLeve } = {}
): Promise<{ jaVerificado?: boolean; enviado: boolean; reaproveitado?: boolean; codigo?: string }> {
  if (usuario.emailVerificado) return { jaVerificado: true, enviado: false };

  if (!opcoes.forcar) {
    const pendente = await prisma.tokenEmail.findFirst({
      where: { usuarioId: usuario.id, usadoEm: null, expiraEm: { gt: new Date() } },
      orderBy: { criadoEm: 'desc' },
    });
    if (pendente && pendente.tentativas < MAX_TENTATIVAS) {
      return { enviado: true, reaproveitado: true };
    }
  }

  const codigo = gerarCodigo();
  const expiraEm = new Date(Date.now() + VALIDADE_EMAIL_MS);
  await prisma.$transaction([
    prisma.tokenEmail.updateMany({
      where: { usuarioId: usuario.id, usadoEm: null },
      data: { usadoEm: new Date() },
    }),
    prisma.tokenEmail.create({
      data: { usuarioId: usuario.id, codigoHash: hashCodigo(codigo), expiraEm },
    }),
  ]);

  const conteudo = emailCodigoVerificacao(codigo);
  let enviado = false;
  try {
    enviado = await enviarEmail({ para: usuario.email, ...conteudo });
  } catch (err) {
    await registrarLogEmail({
      usuarioId: usuario.id,
      tipo: 'VERIFICACAO',
      destino: usuario.email,
      assunto: conteudo.assunto,
      codigo,
      expiraEm,
      status: 'FALHOU',
      erro: err instanceof Error ? err.message : String(err),
    });
    opcoes.log?.error({ email: usuario.email, err }, 'Falha ao enviar código de verificação');
    throw err;
  }
  await registrarLogEmail({
    usuarioId: usuario.id,
    tipo: 'VERIFICACAO',
    destino: usuario.email,
    assunto: conteudo.assunto,
    codigo,
    expiraEm,
    status: enviado ? 'OK' : 'PULADO',
  });
  opcoes.log?.info({ email: usuario.email, enviado }, 'Código de verificação de e-mail gerado');
  return ambiente.producao ? { enviado } : { enviado, codigo };
}

/**
 * Rotas da API v1 do usuário final do app (Carteira CAC).
 * Registradas sob o prefixo /api/v1 — versionadas para que mudanças futuras
 * (ex.: /api/v2) não quebrem apps já instalados.
 */
export async function rotasAppV1(app: FastifyInstance) {
  // ------------------------------------------------------------- cadastro
  app.post(
    '/app/auth/cadastro',
    { preHandler: limitarTaxa({ nome: 'cadastro', max: 10, janelaMs: 60 * 60 * 1000 }) },
    async (req, reply) => {
    const { nome, cpf, email, senha, celular, codigoIndicacao } = cadastroAppSchema.parse(req.body);
    const senhaHash = await gerarHash(senha);
    try {
      const usuario = await prisma.$transaction(async (tx) => {
        // Contas sem e-mail validado NÃO reservam o CPF nem o e-mail: um e-mail
        // digitado errado não pode travar o CPF para sempre. Só contas já
        // verificadas bloqueiam um novo cadastro (dono real). As pendentes que
        // colidem são cadastros abandonados — removemos (a cascata limpa tokens,
        // eventos e o que tiverem sincronizado) para liberar o CPF/e-mail a este
        // novo cadastro, que ao validar o e-mail assume definitivamente.
        const conflitantes = await tx.usuarioApp.findMany({
          where: { OR: [{ cpf }, { email }] },
          select: { id: true, cpf: true, email: true, emailVerificado: true },
        });
        if (conflitantes.some((u) => u.emailVerificado && u.cpf === cpf)) {
          throw conflito('Este CPF já está cadastrado');
        }
        if (conflitantes.some((u) => u.emailVerificado && u.email === email)) {
          throw conflito('Este e-mail já está cadastrado');
        }
        if (conflitantes.length) {
          await tx.usuarioApp.deleteMany({ where: { id: { in: conflitantes.map((u) => u.id) } } });
        }
        return tx.usuarioApp.create({
          data: { nome, cpf, email, celular, senhaHash },
        });
      });
      // Abre o canal de relacionamento: mensagem automática de boas-vindas
      // (WhatsApp/push conforme modelos ativos). Best-effort, não bloqueia.
      dispararBoasVindas({ id: usuario.id, nome: usuario.nome, celular: usuario.celular });
      // Timeline: conta criada. Best-effort, em segundo plano.
      void registrarEventoUsuario(usuario.id, 'CONTA_CRIADA', {
        origem: 'APP',
        descricao: usuario.email,
      });
      // Indicação (referral): vincula ao indicador se veio um código. Best-effort.
      void registrarIndicacaoNoCadastro(usuario.id, codigoIndicacao);
      // Dispara JÁ o código de verificação por e-mail (best-effort): assim o
      // e-mail está a caminho quando o usuário chega na tela de confirmação, em
      // vez de ele esperar por um e-mail que só sairia ao abrir aquela tela. A
      // tela de verificação usa forcar=false e reaproveita este mesmo código.
      void gerarEnviarCodigoEmail(usuario, { log: req.log }).catch(() => {});
      const token = assinarTokenApp(usuario.id);
      reply.code(201);
      return { token, usuario: apresentarUsuarioApp(usuario) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const alvo = String(err.meta?.target ?? '');
        if (alvo.includes('cpf')) throw conflito('Este CPF já está cadastrado');
        if (alvo.includes('email')) throw conflito('Este e-mail já está cadastrado');
        throw conflito('CPF ou e-mail já cadastrado');
      }
      throw err;
    }
  });

  // ---------------------------------------------------------------- login
  app.post(
    '/app/auth/login',
    { preHandler: limitarTaxa({ nome: 'login-app', max: 20, janelaMs: 10 * 60 * 1000 }) },
    async (req) => {
    const { email, senha } = loginSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { email } });
    if (!usuario || !usuario.ativo || !(await conferirSenha(senha, usuario.senhaHash))) {
      throw naoAutorizado('E-mail ou senha inválidos');
    }
    // Login conta como atividade.
    await prisma.usuarioApp.update({
      where: { id: usuario.id },
      data: { ultimoAcessoEm: new Date() },
    });
    const token = assinarTokenApp(usuario.id);
    return { token, usuario: apresentarUsuarioApp(usuario) };
  });

  // --------------------------------------------------------------- logout
  // JWT é stateless: o logout de fato é o app descartar o token. Mantemos a
  // rota para o cliente ter um ponto único e para evolução futura (denylist).
  app.post('/app/auth/logout', { preHandler: exigirApp() }, async () => ({ ok: true }));

  // ------------------------------------------------------------------- eu
  app.get('/app/auth/eu', { preHandler: exigirApp() }, async (req) => {
    const usuario = await prisma.usuarioApp.findUnique({ where: { id: req.usuario!.id } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();
    return { usuario: apresentarUsuarioApp(usuario) };
  });

  // ------------------------------------------------- atualização de perfil
  // Hoje só o celular (capturado no cadastro, mas editável depois — é exigido
  // para contratar serviços do Despachante e para o contato/suporte).
  app.patch('/app/auth/perfil', { preHandler: exigirApp() }, async (req) => {
    const { celular } = atualizarPerfilAppSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { id: req.usuario!.id } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();
    const atualizado = await prisma.usuarioApp.update({
      where: { id: usuario.id },
      data: { celular },
    });
    return { ok: true, usuario: apresentarUsuarioApp(atualizado) };
  });

  // -------------------------------------------- confirmação de e-mail (envio)
  // Gera um código de 6 dígitos e envia por e-mail. Exige sessão: o usuário
  // confirma o e-mail da própria conta.
  //
  // Idempotência: a tela de verificação dispara este envio toda vez que abre.
  // Se o usuário recebe o código, sai do app para lê-lo e volta, a tela remonta
  // e reenviaria — invalidando o código que ele acabou de receber. Por isso, na
  // abertura automática (forcar=false) reaproveitamos um código pendente ainda
  // válido em vez de gerar outro. Só o reenvio manual (forcar=true) gera um novo.
  app.post('/app/auth/email/enviar', { preHandler: exigirApp() }, async (req) => {
    const { forcar } = enviarEmailSchema.parse(req.body ?? {});
    const usuario = await prisma.usuarioApp.findUnique({ where: { id: req.usuario!.id } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();

    const r = await gerarEnviarCodigoEmail(usuario, { forcar, log: req.log });
    if (r.jaVerificado) return { ok: true, jaVerificado: true };
    // Fora de produção, `codigo` vem preenchido para testar sem caixa de e-mail.
    const resposta: { ok: true; enviado: boolean; reaproveitado?: boolean; codigo?: string } = {
      ok: true,
      enviado: r.enviado,
    };
    if (r.reaproveitado) resposta.reaproveitado = true;
    if (r.codigo) resposta.codigo = r.codigo;
    return resposta;
  });

  // --------------------------------------- confirmação de e-mail (verificação)
  app.post('/app/auth/email/confirmar', { preHandler: exigirApp() }, async (req) => {
    const { codigo } = confirmarEmailSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { id: req.usuario!.id } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();
    if (usuario.emailVerificado) return { ok: true, usuario: apresentarUsuarioApp(usuario) };

    const registro = await prisma.tokenEmail.findFirst({
      where: { usuarioId: usuario.id, usadoEm: null },
      orderBy: { criadoEm: 'desc' },
    });
    if (!registro || registro.expiraEm < new Date() || registro.tentativas >= MAX_TENTATIVAS) {
      throw naoAutorizado('Código inválido ou expirado. Peça um novo.');
    }
    if (registro.codigoHash !== hashCodigo(codigo)) {
      await prisma.tokenEmail.update({
        where: { id: registro.id },
        data: { tentativas: { increment: 1 } },
      });
      throw naoAutorizado('Código incorreto.');
    }

    const [atualizado] = await prisma.$transaction([
      prisma.usuarioApp.update({ where: { id: usuario.id }, data: { emailVerificado: true } }),
      prisma.tokenEmail.update({ where: { id: registro.id }, data: { usadoEm: new Date() } }),
    ]);
    return { ok: true, usuario: apresentarUsuarioApp(atualizado) };
  });

  // ------------------------------------------ troca de senha (usuário logado)
  app.post('/app/auth/senha/alterar', { preHandler: exigirApp() }, async (req) => {
    const { senhaAtual, senhaNova } = alterarSenhaSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { id: req.usuario!.id } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();
    if (!(await conferirSenha(senhaAtual, usuario.senhaHash))) {
      throw naoAutorizado('Senha atual incorreta.');
    }
    await prisma.usuarioApp.update({
      where: { id: usuario.id },
      data: { senhaHash: await gerarHash(senhaNova) },
    });
    return { ok: true };
  });

  // --------------------------------------------------- esqueci minha senha
  app.post(
    '/app/auth/senha/esqueci',
    { preHandler: limitarTaxa({ nome: 'esqueci', max: 5, janelaMs: 60 * 60 * 1000 }) },
    async (req) => {
    const { email } = esqueciSenhaSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { email } });

    // Resposta genérica de propósito: não revela se o e-mail existe.
    const resposta: { ok: true; codigo?: string } = { ok: true };

    if (usuario && usuario.ativo) {
      const codigo = gerarCodigo();
      const expiraEm = new Date(Date.now() + VALIDADE_RESET_MS);
      await prisma.$transaction([
        prisma.tokenSenha.updateMany({
          where: { usuarioId: usuario.id, usadoEm: null },
          data: { usadoEm: new Date() },
        }),
        prisma.tokenSenha.create({
          data: {
            usuarioId: usuario.id,
            tokenHash: hashCodigo(codigo),
            expiraEm,
          },
        }),
      ]);
      const conteudo = emailResetSenha(codigo);
      let enviado = false;
      try {
        enviado = await enviarEmail({ para: usuario.email, ...conteudo });
      } catch (err) {
        await registrarLogEmail({
          usuarioId: usuario.id,
          tipo: 'RESET',
          destino: usuario.email,
          assunto: conteudo.assunto,
          codigo,
          expiraEm,
          status: 'FALHOU',
          erro: err instanceof Error ? err.message : String(err),
        });
        req.log.error({ email, err }, 'Falha ao enviar código de reset de senha');
        throw err;
      }
      await registrarLogEmail({
        usuarioId: usuario.id,
        tipo: 'RESET',
        destino: usuario.email,
        assunto: conteudo.assunto,
        codigo,
        expiraEm,
        status: enviado ? 'OK' : 'PULADO',
      });
      req.log.info({ email, enviado }, 'Código de reset de senha gerado');
      if (!ambiente.producao) resposta.codigo = codigo;
    }

    return resposta;
  });

  // ----------------------------------------------------- redefinir a senha
  app.post(
    '/app/auth/senha/redefinir',
    { preHandler: limitarTaxa({ nome: 'redefinir', max: 10, janelaMs: 15 * 60 * 1000 }) },
    async (req) => {
    const { email, codigo, senha } = redefinirSenhaSchema.parse(req.body);
    const usuario = await prisma.usuarioApp.findUnique({ where: { email } });
    if (!usuario) throw naoAutorizado('Código inválido ou expirado');

    const registro = await prisma.tokenSenha.findFirst({
      where: { usuarioId: usuario.id, usadoEm: null },
      orderBy: { criadoEm: 'desc' },
    });
    if (!registro || registro.expiraEm < new Date() || registro.tentativas >= MAX_TENTATIVAS) {
      throw naoAutorizado('Código inválido ou expirado. Peça um novo.');
    }
    if (registro.tokenHash !== hashCodigo(codigo)) {
      await prisma.tokenSenha.update({
        where: { id: registro.id },
        data: { tentativas: { increment: 1 } },
      });
      throw naoAutorizado('Código incorreto.');
    }

    await prisma.$transaction([
      prisma.usuarioApp.update({
        where: { id: usuario.id },
        data: { senhaHash: await gerarHash(senha) },
      }),
      prisma.tokenSenha.update({ where: { id: registro.id }, data: { usadoEm: new Date() } }),
      // Invalida outros códigos pendentes do mesmo usuário.
      prisma.tokenSenha.updateMany({
        where: { usuarioId: usuario.id, usadoEm: null },
        data: { usadoEm: new Date() },
      }),
    ]);

    return { ok: true };
  });
}
