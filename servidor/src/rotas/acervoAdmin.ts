import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { naoEncontrado, invalido } from '../http/erros.js';
import { apresentarFiliacao } from '../dominio/filiacao.js';
import { listarStatus } from '../dominio/despachanteCatalogo.js';

const TIPOS = new Set(['armas', 'documentos', 'habitualidades', 'locais_tiro', 'arquivos', 'fotos', 'processos', 'perfil']);

const criarRegistroSchema = z.object({
  tipo: z.string().refine((t) => TIPOS.has(t), 'Tipo inválido'),
  registroId: z.string().optional(),
  dados: z.record(z.string(), z.unknown()),
});

function agora(): string {
  return new Date().toISOString();
}

/** Faz parse de JSON tolerante (meta da timeline); devolve a string crua se falhar. */
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

async function acharUsuario(id: string) {
  const u = await prisma.usuarioApp.findUnique({ where: { id } });
  if (!u) throw naoEncontrado('Usuário não encontrado');
  return u;
}

/** Lê os registros sincronizados de um usuário, agrupados por tipo. */
async function lerAcervo(usuarioId: string) {
  const linhas = await prisma.registroSync.findMany({
    where: { usuarioId, removido: false },
  });
  const por: Record<string, Record<string, unknown>[]> = {};
  for (const l of linhas) {
    (por[l.tipo] ??= []).push(JSON.parse(l.dados) as Record<string, unknown>);
  }
  // Habitualidades sempre da mais recente para a mais antiga (mesma regra do app
  // em ordenarSessoes): ordena por data da sessão, desempatando por criação.
  por.habitualidades?.sort(
    (a, b) =>
      String(b.data ?? '').localeCompare(String(a.data ?? '')) ||
      String(b.criado_em ?? '').localeCompare(String(a.criado_em ?? ''))
  );
  return por;
}

export async function rotasAcervoAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  // Timeline de ações do usuário (histórico para o backoffice). Mais recente no
  // topo. Limitado para não explodir em contas antigas.
  app.get('/api/admin/usuarios-app/:id/eventos', async (req) => {
    const { id } = req.params as { id: string };
    const eventos = await prisma.eventoUsuario.findMany({
      where: { usuarioId: id },
      orderBy: { criadoEm: 'desc' },
      take: 500,
    });
    return {
      eventos: eventos.map((e) => ({
        id: e.id,
        tipo: e.tipo,
        descricao: e.descricao,
        origem: e.origem,
        meta: e.meta ? safeJson(e.meta) : null,
        criadoEm: e.criadoEm.toISOString(),
      })),
    };
  });

  // Exclusão PERMANENTE de um usuário (cascata do schema: registros_sync,
  // arquivos_sync, eventos, filiações, processos, vínculos…; dispositivos e usos
  // de cupom ficam órfãos via SetNull). Trava de segurança: o admin precisa
  // enviar o NOME COMPLETO exato do usuário (confirmacaoNome) — o front obriga a
  // colar o nome e o servidor revalida, para não excluir por clique acidental.
  // Não cancela assinaturas externas (Asaas/loja): faça isso antes se aplicável.
  app.delete('/api/admin/usuarios-app/:id', async (req) => {
    const { id } = req.params as { id: string };
    const { confirmacaoNome } = z
      .object({ confirmacaoNome: z.string() })
      .parse(req.body);
    const u = await prisma.usuarioApp.findUnique({ where: { id }, select: { id: true, nome: true, email: true } });
    if (!u) throw naoEncontrado('Usuário não encontrado');
    if (confirmacaoNome.trim() !== u.nome.trim()) {
      throw invalido('O nome digitado não confere com o nome do usuário.');
    }
    await prisma.usuarioApp.delete({ where: { id: u.id } });
    return { ok: true, email: u.email };
  });

  // Perfil completo + acervo do usuário do app.
  app.get('/api/admin/usuarios-app/:id/perfil', async (req) => {
    const { id } = req.params as { id: string };
    const u = await acharUsuario(id);
    const vinculos = await prisma.vinculoEntidade.findMany({
      where: { usuarioId: id },
      include: { entidade: { select: { id: true, nome: true } } },
    });
    const acervo = await lerAcervo(id);

    // Filiação à liga (a mais recente), para a gestão no próprio perfil.
    const filiacaoRaw = await prisma.filiacaoLiga.findFirst({
      where: { usuarioId: id },
      orderBy: { criadoEm: 'desc' },
    });

    // Processos do despachante contratados pelo usuário (status rico).
    const processosRaw = await prisma.processoDespachante.findMany({
      where: { usuarioId: id },
      orderBy: { criadoEm: 'desc' },
    });
    const metaStatus = new Map((processosRaw.length ? await listarStatus() : []).map((s) => [s.codigo, s]));
    const processos = processosRaw.map((p) => ({
      id: p.id,
      tipoServico: p.tipoServico,
      status: p.status,
      statusLabel: metaStatus.get(p.status)?.label ?? p.status,
      statusCor: metaStatus.get(p.status)?.cor ?? '#8a8f98',
      valorCentavos: p.valorCentavos,
      armaNome: p.armaNome,
      invoiceUrl: p.invoiceUrl,
      criadoEm: p.criadoEm.toISOString(),
    }));

    // Código de confirmação de e-mail atual (quando a conta NÃO está validada):
    // é o que o suporte lê para informar o usuário quando o e-mail não chega.
    // Mostra só se ainda há um token vivo (não usado e não expirado) e casa a
    // validade do token com o código em texto claro do log de envio.
    let codigoVerificacaoAtual: {
      codigo: string;
      expiraEm: string;
      criadoEm: string;
      tentativas: number;
      statusEnvio: string;
    } | null = null;
    if (!u.emailVerificado) {
      const tokenVivo = await prisma.tokenEmail.findFirst({
        where: { usuarioId: id, usadoEm: null, expiraEm: { gt: new Date() } },
        orderBy: { criadoEm: 'desc' },
        select: { expiraEm: true, tentativas: true },
      });
      if (tokenVivo) {
        const log = await prisma.logEmail.findFirst({
          where: { usuarioId: id, tipo: 'VERIFICACAO', codigo: { not: null } },
          orderBy: { criadoEm: 'desc' },
          select: { codigo: true, criadoEm: true, status: true },
        });
        if (log?.codigo) {
          codigoVerificacaoAtual = {
            codigo: log.codigo,
            expiraEm: tokenVivo.expiraEm.toISOString(),
            criadoEm: log.criadoEm.toISOString(),
            tentativas: tokenVivo.tentativas,
            statusEnvio: log.status,
          };
        }
      }
    }

    // Versão do app (a mais nova entre os aparelhos ativos) + plataformas.
    const dispositivos = await prisma.dispositivoPush.findMany({
      where: { usuarioId: id, ativo: true },
      select: { plataforma: true, appVersao: true },
    });
    const appVersao =
      dispositivos
        .map((d) => d.appVersao)
        .filter((v): v is string => !!v)
        .sort((a, b) => {
          const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
          const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
          for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const d = (pa[i] ?? 0) - (pb[i] ?? 0);
            if (d !== 0) return d;
          }
          return 0;
        })
        .at(-1) ?? null;

    return {
      usuario: {
        id: u.id,
        nome: u.nome,
        email: u.email,
        cpf: u.cpf,
        celular: u.celular,
        ativo: u.ativo,
        premium: u.premium,
        premiumTipo: u.premiumTipo,
        emailVerificado: u.emailVerificado,
        codigoVerificacaoAtual,
        entidades: vinculos.map((v) => ({ id: v.entidade.id, nome: v.entidade.nome, origem: v.origem })),
        ultimoAcessoEm: u.ultimoAcessoEm,
        criadoEm: u.criadoEm,
        appVersao,
        plataformas: [...new Set(dispositivos.map((d) => d.plataforma))],
      },
      armas: acervo.armas ?? [],
      documentos: acervo.documentos ?? [],
      habitualidades: acervo.habitualidades ?? [],
      locais: acervo.locais_tiro ?? [],
      arquivos: acervo.arquivos ?? [],
      // Fotos das armas (dados crus: { id, arma_id, ordem, ... }); o blob de cada
      // uma é baixado pelo backoffice via /arquivo/<foto.id>.
      fotos: acervo.fotos ?? [],
      // Perfil de habitualidade (linha única): o "ano de início" da contagem.
      // Null quando o usuário nunca ajustou (o backoffice deriva do CR).
      perfil: acervo.perfil?.[0] ?? null,
      filiacao: filiacaoRaw
        ? { ...apresentarFiliacao(filiacaoRaw), docArquivoId: filiacaoRaw.docArquivoId }
        : null,
      processos,
    };
  });

  // Cria ou edita um registro (ex.: adicionar documento). Propaga ao app no sync.
  app.post('/api/admin/usuarios-app/:id/registros', async (req, reply) => {
    const { id } = req.params as { id: string };
    await acharUsuario(id);
    const { tipo, registroId, dados } = criarRegistroSchema.parse(req.body);

    const rid = registroId ?? (dados.id as string) ?? randomUUID();
    const existente = await prisma.registroSync.findUnique({
      where: { usuarioId_tipo_registroId: { usuarioId: id, tipo, registroId: rid } },
    });

    // Normaliza carimbos (o app usa criado_em/atualizado_em nas tabelas locais).
    const corpo: Record<string, unknown> = { ...dados, id: rid };
    if (!corpo.criado_em) corpo.criado_em = existente ? JSON.parse(existente.dados).criado_em ?? agora() : agora();
    corpo.atualizado_em = agora();

    await prisma.registroSync.upsert({
      where: { usuarioId_tipo_registroId: { usuarioId: id, tipo, registroId: rid } },
      create: {
        usuarioId: id,
        tipo,
        registroId: rid,
        dados: JSON.stringify(corpo),
        atualizadoEm: new Date(),
        removido: false,
      },
      update: { dados: JSON.stringify(corpo), atualizadoEm: new Date(), removido: false },
    });

    reply.code(201);
    return { registroId: rid, dados: corpo };
  });

  // Exclui um registro (tombstone) — some no app na próxima sincronização.
  app.delete('/api/admin/usuarios-app/:id/registros/:tipo/:registroId', async (req, reply) => {
    const { id, tipo, registroId } = req.params as { id: string; tipo: string; registroId: string };
    await acharUsuario(id);
    await prisma.registroSync.upsert({
      where: { usuarioId_tipo_registroId: { usuarioId: id, tipo, registroId } },
      create: {
        usuarioId: id,
        tipo,
        registroId,
        dados: '{}',
        atualizadoEm: new Date(),
        removido: true,
      },
      update: { removido: true, atualizadoEm: new Date() },
    });
    reply.code(204);
    return null;
  });

  // Anexa um arquivo (PDF/foto) a um documento do usuário: guarda o blob e cria
  // o metadado 'arquivos' que desce para o app na próxima sincronização.
  app.post('/api/admin/usuarios-app/:id/arquivo', async (req, reply) => {
    const { id } = req.params as { id: string };
    await acharUsuario(id);
    const { documentoId, nome, mime, base64 } = z
      .object({
        documentoId: z.string().min(1),
        nome: z.string().min(1),
        mime: z.string().optional().nullable(),
        base64: z.string().min(1),
      })
      .parse(req.body);

    const buf = Buffer.from(base64, 'base64');
    const conteudo = new Uint8Array(buf.byteLength);
    conteudo.set(buf);
    const arquivoId = randomUUID();

    await prisma.arquivoSync.create({
      data: { usuarioId: id, registroId: arquivoId, mime: mime ?? null, tamanho: conteudo.length, conteudo },
    });
    await prisma.registroSync.create({
      data: {
        usuarioId: id,
        tipo: 'arquivos',
        registroId: arquivoId,
        dados: JSON.stringify({
          id: arquivoId,
          documento_id: documentoId,
          nome,
          uri: '',
          mime: mime ?? null,
          tamanho: conteudo.length,
          criado_em: agora(),
        }),
        atualizadoEm: new Date(),
        removido: false,
      },
    });

    reply.code(201);
    return { arquivoId };
  });

  // Baixa o conteúdo de um arquivo/foto do usuário (para visualizar).
  app.get('/api/admin/usuarios-app/:id/arquivo/:registroId', async (req) => {
    const { id, registroId } = req.params as { id: string; registroId: string };
    const a = await prisma.arquivoSync.findUnique({
      where: { usuarioId_registroId: { usuarioId: id, registroId } },
    });
    if (!a) throw naoEncontrado('Arquivo não encontrado');
    return {
      registroId: a.registroId,
      mime: a.mime,
      base64: Buffer.from(a.conteudo).toString('base64'),
    };
  });
}
