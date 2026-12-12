import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';
import {
  atualizarModalidadeSchema,
  atualizarProvaSchema,
  criarModalidadeSchema,
  criarProvaSchema,
  moderarExecucaoSchema,
} from '../dominio/validacao.js';
import { ABRANGENCIAS_COM_ENTIDADE } from '../dominio/tipos.js';
import { naoEncontrado } from '../http/erros.js';
import { exigirAdmin } from '../http/guardas.js';
import { compactarVideo } from '../integracoes/videoProvas.js';
import { alinharAlvo } from '../integracoes/alinharAlvo.js';
import {
  apresentarExecucao,
  apresentarInscricao,
  apresentarModalidade,
  apresentarProva,
  montarRankingModalidade,
  serializarCalibres,
} from './provasComum.js';

/**
 * CRUD das PROVAS DA LIGA pelo ADMIN do backoffice (super admin / suporte).
 * A liga é a dona — não há escopo de entidade. Reaproveita a mesma mecânica das
 * competições, com modalidades no lugar das categorias.
 */
export async function rotasAdminProvas(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  async function acharProva(id: string) {
    const p = await prisma.provaLiga.findUnique({ where: { id } });
    if (!p) throw naoEncontrado('Prova não encontrada');
    return p;
  }
  async function acharModalidade(id: string) {
    const m = await prisma.modalidadeProva.findUnique({ where: { id } });
    if (!m) throw naoEncontrado('Modalidade não encontrada');
    return m;
  }

  // ----------------------------------------------------------------- provas
  app.get('/api/admin/provas', async () => {
    const provas = await prisma.provaLiga.findMany({
      orderBy: { dataInicio: 'desc' },
      include: {
        entidades: { select: { entidadeId: true } },
        _count: { select: { modalidades: true, inscricoes: true } },
      },
    });
    return { provas: provas.map(apresentarProva) };
  });

  app.post('/api/admin/provas', async (req, reply) => {
    const d = criarProvaSchema.parse(req.body);
    const entidadeIds = (ABRANGENCIAS_COM_ENTIDADE as string[]).includes(d.abrangencia)
      ? d.entidadeIds
      : [];
    const prova = await prisma.provaLiga.create({
      data: {
        nome: d.nome,
        descricao: d.descricao ?? null,
        bannerUrl: d.bannerUrl ?? null,
        regras: d.regras ?? null,
        abrangencia: d.abrangencia,
        valorPacoteCentavos: d.valorPacoteCentavos ?? null,
        dataInicio: d.dataInicio,
        dataFim: d.dataFim,
        ativo: d.ativo ?? true,
        ...(d.disponivel !== undefined ? { disponivel: d.disponivel } : {}),
        entidades: { create: entidadeIds.map((entidadeId) => ({ entidadeId })) },
      },
      include: { entidades: { select: { entidadeId: true } }, _count: { select: { modalidades: true, inscricoes: true } } },
    });
    reply.code(201);
    return { prova: apresentarProva(prova) };
  });

  app.get('/api/admin/provas/:id', async (req) => {
    const { id } = req.params as { id: string };
    await acharProva(id);
    const prova = await prisma.provaLiga.findUnique({
      where: { id },
      include: {
        entidades: { select: { entidadeId: true } },
        modalidades: {
          orderBy: { criadoEm: 'asc' },
          include: { _count: { select: { inscricoes: true } } },
        },
        _count: { select: { modalidades: true, inscricoes: true } },
      },
    });
    return { prova: apresentarProva(prova!) };
  });

  app.patch('/api/admin/provas/:id', async (req) => {
    const { id } = req.params as { id: string };
    await acharProva(id);
    const d = atualizarProvaSchema.parse(req.body);

    const prova = await prisma.$transaction(async (tx) => {
      await tx.provaLiga.update({
        where: { id },
        data: {
          ...(d.nome !== undefined ? { nome: d.nome } : {}),
          ...(d.descricao !== undefined ? { descricao: d.descricao } : {}),
          ...(d.bannerUrl !== undefined ? { bannerUrl: d.bannerUrl } : {}),
          ...(d.regras !== undefined ? { regras: d.regras } : {}),
          ...(d.abrangencia !== undefined ? { abrangencia: d.abrangencia } : {}),
          ...(d.valorPacoteCentavos !== undefined ? { valorPacoteCentavos: d.valorPacoteCentavos } : {}),
          ...(d.dataInicio !== undefined ? { dataInicio: d.dataInicio } : {}),
          ...(d.dataFim !== undefined ? { dataFim: d.dataFim } : {}),
          ...(d.ativo !== undefined ? { ativo: d.ativo } : {}),
          ...(d.disponivel !== undefined ? { disponivel: d.disponivel } : {}),
        },
      });
      // Reconcilia entidades elegíveis quando a lista é enviada. Públicos sem
      // entidade (NACIONAL/TODOS) zeram a lista.
      if (d.entidadeIds !== undefined) {
        await tx.provaEntidade.deleteMany({ where: { provaId: id } });
        const semEntidade =
          d.abrangencia !== undefined &&
          !(ABRANGENCIAS_COM_ENTIDADE as string[]).includes(d.abrangencia);
        const ids = semEntidade ? [] : d.entidadeIds;
        if (ids.length > 0) {
          await tx.provaEntidade.createMany({
            data: ids.map((entidadeId) => ({ provaId: id, entidadeId })),
          });
        }
      }
      return tx.provaLiga.findUnique({
        where: { id },
        include: { entidades: { select: { entidadeId: true } }, _count: { select: { modalidades: true, inscricoes: true } } },
      });
    });
    return { prova: apresentarProva(prova!) };
  });

  app.delete('/api/admin/provas/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await acharProva(id);
    await prisma.provaLiga.delete({ where: { id } });
    reply.code(204);
    return null;
  });

  // ------------------------------------------------------------ modalidades
  app.post('/api/admin/provas/:id/modalidades', async (req, reply) => {
    const { id } = req.params as { id: string };
    await acharProva(id);
    const d = criarModalidadeSchema.parse(req.body);
    const mod = await prisma.modalidadeProva.create({
      data: {
        provaId: id,
        nome: d.nome,
        descricao: d.descricao ?? null,
        regras: d.regras ?? null,
        ordenamento: d.ordenamento ?? 'MAIOR',
        categoriaArmamento: d.categoriaArmamento,
        calibresPermitidos: serializarCalibres(d.calibresPermitidos),
        distanciaMetros: d.distanciaMetros ?? null,
        valorCentavos: d.valorCentavos ?? 0,
        permiteMultiplasInscricoes: d.permiteMultiplasInscricoes ?? false,
        dataInicio: d.dataInicio ?? null,
        dataFim: d.dataFim ?? null,
        modeloAlvoId: d.modeloAlvoId ?? null,
      },
    });
    reply.code(201);
    return { modalidade: apresentarModalidade(mod) };
  });

  app.patch('/api/admin/modalidades/:id', async (req) => {
    const { id } = req.params as { id: string };
    await acharModalidade(id);
    const d = atualizarModalidadeSchema.parse(req.body);
    const mod = await prisma.modalidadeProva.update({
      where: { id },
      data: {
        ...(d.nome !== undefined ? { nome: d.nome } : {}),
        ...(d.descricao !== undefined ? { descricao: d.descricao } : {}),
        ...(d.regras !== undefined ? { regras: d.regras } : {}),
        ...(d.ordenamento !== undefined ? { ordenamento: d.ordenamento } : {}),
        ...(d.categoriaArmamento !== undefined ? { categoriaArmamento: d.categoriaArmamento } : {}),
        ...(d.calibresPermitidos !== undefined ? { calibresPermitidos: serializarCalibres(d.calibresPermitidos) } : {}),
        ...(d.distanciaMetros !== undefined ? { distanciaMetros: d.distanciaMetros } : {}),
        ...(d.valorCentavos !== undefined ? { valorCentavos: d.valorCentavos } : {}),
        ...(d.permiteMultiplasInscricoes !== undefined ? { permiteMultiplasInscricoes: d.permiteMultiplasInscricoes } : {}),
        ...(d.dataInicio !== undefined ? { dataInicio: d.dataInicio } : {}),
        ...(d.dataFim !== undefined ? { dataFim: d.dataFim } : {}),
        ...(d.modeloAlvoId !== undefined ? { modeloAlvoId: d.modeloAlvoId } : {}),
      },
    });
    return { modalidade: apresentarModalidade(mod) };
  });

  app.delete('/api/admin/modalidades/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await acharModalidade(id);
    await prisma.modalidadeProva.delete({ where: { id } });
    reply.code(204);
    return null;
  });

  // ------------------------------------------------------------ inscrições
  // Lista de inscritos da prova (base dos relatórios e da moderação).
  app.get('/api/admin/provas/:id/inscricoes', async (req) => {
    const { id } = req.params as { id: string };
    await acharProva(id);
    const inscricoes = await prisma.inscricaoProva.findMany({
      where: { provaId: id },
      orderBy: { criadoEm: 'desc' },
      include: {
        execucao: true,
        usuario: { select: { nome: true, cpf: true } },
        modalidade: { select: { nome: true } },
      },
    });
    return { inscricoes: inscricoes.map(apresentarInscricao) };
  });

  // Cópia IMUTÁVEL do CRAF da inscrição (fica disponível mesmo que o usuário
  // apague o documento no app). Servida com o content-type original.
  app.get('/api/admin/inscricoes/:id/craf', async (req, reply) => {
    const { id } = req.params as { id: string };
    const craf = await prisma.crafInscricao.findUnique({ where: { inscricaoId: id } });
    if (!craf) throw naoEncontrado('CRAF não encontrado');
    reply.header('Content-Type', craf.mime);
    reply.header('Cache-Control', 'private, max-age=86400');
    return reply.send(Buffer.from(craf.dados));
  });

  // -------------------------------------------------------------- moderação
  // Include + mapeamento comuns do contexto de moderação de uma execução.
  const incluirContexto = {
    inscricao: {
      include: {
        usuario: { select: { nome: true, cpf: true } },
        modalidade: { select: { nome: true, ordenamento: true, modeloAlvoId: true } },
        prova: { select: { id: true, nome: true } },
      },
    },
  } as const;

  type ExecComContexto = Parameters<typeof apresentarExecucao>[0] & {
    inscricao: {
      id: string;
      armaEspecie: string | null;
      armaCalibre: string | null;
      crafNumero: string | null;
      usuario: { nome: string };
      modalidade: { nome: string; ordenamento: string; modeloAlvoId: string | null };
      prova: { id: string; nome: string };
    };
  };

  function comContexto(e: ExecComContexto) {
    return {
      ...apresentarExecucao(e),
      provaId: e.inscricao.prova.id,
      provaNome: e.inscricao.prova.nome,
      modalidadeNome: e.inscricao.modalidade.nome,
      modeloAlvoId: e.inscricao.modalidade.modeloAlvoId,
      ordenamento: e.inscricao.modalidade.ordenamento,
      usuarioNome: e.inscricao.usuario.nome,
      armaEspecie: e.inscricao.armaEspecie,
      armaCalibre: e.inscricao.armaCalibre,
      crafNumero: e.inscricao.crafNumero,
      inscricaoId: e.inscricao.id,
    };
  }

  // Fila de moderação: execuções pendentes (com contexto para conferência).
  app.get('/api/admin/execucoes/pendentes', async () => {
    const execucoes = await prisma.execucaoProva.findMany({
      where: { statusModeracao: 'PENDENTE', alvoUploadId: { not: null } },
      orderBy: { criadoEm: 'asc' },
      include: incluirContexto,
    });
    return { execucoes: execucoes.map(comContexto) };
  });

  // TODAS as execuções (com alvo) de uma prova — pendentes e já moderadas —
  // para permitir REANALISAR a qualquer momento. Pendentes primeiro, depois as
  // mais recentes.
  app.get('/api/admin/provas/:id/execucoes', async (req) => {
    const { id } = req.params as { id: string };
    const execucoes = await prisma.execucaoProva.findMany({
      where: { alvoUploadId: { not: null }, inscricao: { provaId: id } },
      orderBy: { criadoEm: 'desc' },
      include: incluirContexto,
    });
    const itens = execucoes.map(comContexto);
    // Pendentes no topo.
    itens.sort((a, b) => (a.statusModeracao === 'PENDENTE' ? -1 : 0) - (b.statusModeracao === 'PENDENTE' ? -1 : 0));
    return { execucoes: itens };
  });

  // Uma execução específica (com contexto) — para abrir a moderação direto de
  // uma inscrição/ranking, inclusive para rever/remarcar.
  app.get('/api/admin/execucoes/:id', async (req) => {
    const { id } = req.params as { id: string };
    const e = await prisma.execucaoProva.findUnique({ where: { id }, include: incluirContexto });
    if (!e) throw naoEncontrado('Execução não encontrada');
    return { execucao: comContexto(e) };
  });

  app.patch('/api/admin/execucoes/:id/moderar', async (req) => {
    const { id } = req.params as { id: string };
    const d = moderarExecucaoSchema.parse(req.body);
    const atual = await prisma.execucaoProva.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Execução não encontrada');

    const execucao = await prisma.execucaoProva.update({
      where: { id },
      data: {
        statusModeracao: d.status,
        justificativa: d.justificativa,
        pontuacaoFinal: d.status === 'ACEITO' ? d.pontuacaoFinal ?? null : null,
        ...(d.marcacaoAlvo !== undefined
          ? { marcacaoAlvo: d.marcacaoAlvo ? JSON.stringify(d.marcacaoAlvo) : null }
          : {}),
        moderadorId: req.usuario!.id,
        moderadoEm: new Date(),
      },
    });

    // Plano B: com o vídeo já revisado, re-encoda menor e arquiva (em segundo
    // plano, sem travar a resposta). Só para vídeo no servidor ainda não compactado.
    if (atual.videoArquivo && !atual.videoCompactado) {
      const origem = atual.videoArquivo;
      void (async () => {
        try {
          const r = await compactarVideo(id, origem);
          if (r) {
            await prisma.execucaoProva.update({
              where: { id },
              data: { videoArquivo: r.arquivo, videoTamanho: r.tamanho, videoCompactado: true },
            });
          }
        } catch (e) {
          req.log.error({ err: e }, '[provas] falha ao compactar vídeo pós-moderação');
        }
      })();
    }

    return { execucao: apresentarExecucao(execucao) };
  });

  // Auto-alinhamento: projeta o modelo de alvo sobre a foto do atirador (ORB).
  // Devolve os 4 cantos (0..1) p/ o backoffice encaixar; ok:false cai no manual.
  app.post('/api/admin/execucoes/:id/alinhar', async (req) => {
    const { id } = req.params as { id: string };
    const e = await prisma.execucaoProva.findUnique({
      where: { id },
      include: { inscricao: { include: { modalidade: { select: { modeloAlvoId: true } } } } },
    });
    if (!e || !e.alvoUploadId) return { ok: false, erro: 'sem_foto' };
    const modeloId = e.inscricao.modalidade.modeloAlvoId;
    if (!modeloId) return { ok: false, erro: 'sem_modelo' };
    const modelo = await prisma.modeloAlvo.findUnique({ where: { id: modeloId } });
    if (!modelo?.referenciaUrl) return { ok: false, erro: 'sem_referencia' };
    const refId = modelo.referenciaUrl.split('/').pop() ?? '';
    const [alvo, ref] = await Promise.all([
      prisma.upload.findUnique({ where: { id: e.alvoUploadId } }),
      prisma.upload.findUnique({ where: { id: refId } }),
    ]);
    if (!alvo || !ref) return { ok: false, erro: 'upload_ausente' };
    return alinharAlvo(Buffer.from(alvo.dados), alvo.mime, Buffer.from(ref.dados), ref.mime);
  });

  // ---------------------------------------------------------------- ranking
  app.get('/api/admin/modalidades/:id/ranking', async (req) => {
    const { id } = req.params as { id: string };
    const r = await montarRankingModalidade(id);
    if (!r) throw naoEncontrado('Modalidade não encontrada');
    return r;
  });
}
