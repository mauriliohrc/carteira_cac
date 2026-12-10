import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../db/cliente.js';
import {
  confirmarVideoSchema,
  enviarAlvoSchema,
  iniciarExecucaoSchema,
  inscreverProvaSchema,
} from '../../dominio/validacao.js';
import { usuarioFiliado } from '../../dominio/filiacao.js';
import { criarCliente, criarCobranca, cancelarCobranca } from '../../integracoes/asaas.js';
import { analisarAlvo } from '../../integracoes/geminiAlvo.js';
import { adicionarNaPlaylist, criarSessaoUpload, urlDoVideo } from '../../integracoes/youtube.js';
import {
  MAX_VIDEO_BYTES,
  removerVideo,
  salvarVideoPendente,
} from '../../integracoes/videoProvas.js';
import { invalido, naoAutorizado, naoEncontrado } from '../../http/erros.js';
import { exigirApp } from '../../http/guardas.js';
import {
  apresentarExecucao,
  apresentarInscricao,
  apresentarModalidade,
  montarRankingModalidade,
} from '../provasComum.js';

/** Código único de auditoria (título do vídeo no YouTube; não expõe o usuário). */
function gerarIdentificadorAuditoria(): string {
  return `AUD-${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
}

/** Vencimento (YYYY-MM-DD) daqui a `dias` dias — para a cobrança do Asaas. */
function vencimentoEmDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Limite da cópia do CRAF guardada na inscrição (foto/scan de documento). */
const CRAF_MAX_BYTES = 8 * 1024 * 1024;

/**
 * PROVAS DA LIGA no APP. Rotas dedicadas (não passam pelo sync genérico, então
 * versões antigas do app não são afetadas). Só o filiado ATIVO e elegível vê e
 * se inscreve; inscrição paga abre checkout do Asaas (como o despachante).
 */
export async function rotasProvasAppV1(app: FastifyInstance) {
  app.addHook('preHandler', exigirApp());

  // Upload do vídeo (plano B, sem YouTube) chega como corpo binário cru: não
  // bufferizamos — devolvemos o próprio stream para gravar direto em disco.
  app.addContentTypeParser(
    [
      'application/octet-stream',
      'video/mp4',
      'video/quicktime',
      'video/webm',
      'image/jpeg',
      'image/png',
    ],
    (_req, payload, done) => done(null, payload)
  );

  /** Lê um stream inteiro em um Buffer (uso só p/ imagens pequenas: foto do alvo). */
  function lerStreamBuffer(stream: import('node:stream').Readable, max: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const partes: Buffer[] = [];
      let tamanho = 0;
      stream.on('data', (c: Buffer) => {
        tamanho += c.length;
        if (tamanho > max) {
          stream.destroy();
          reject(new Error('alvo_muito_grande'));
          return;
        }
        partes.push(c);
      });
      stream.on('end', () => resolve(Buffer.concat(partes)));
      stream.on('error', reject);
    });
  }

  /** Entidades às quais o usuário está vinculado (para provas específicas). */
  async function entidadesDoUsuario(usuarioId: string): Promise<string[]> {
    const vinculos = await prisma.vinculoEntidade.findMany({
      where: { usuarioId },
      select: { entidadeId: true },
    });
    return vinculos.map((v) => v.entidadeId);
  }

  // --------------------------------------------------- listar provas elegíveis
  app.get('/app/provas', async (req) => {
    const usuarioId = req.usuario!.id;
    // Regra 1.1/1.3: sem filiação ativa, não existe prova para este usuário.
    if (!(await usuarioFiliado(usuarioId))) return { provas: [] };

    const entIds = await entidadesDoUsuario(usuarioId);
    const provas = await prisma.provaLiga.findMany({
      where: {
        ativo: true,
        dataFim: { gte: new Date() },
        OR: [
          { abrangencia: 'NACIONAL' },
          { entidades: { some: { entidadeId: { in: entIds.length ? entIds : ['__nenhuma__'] } } } },
        ],
      },
      orderBy: { dataInicio: 'asc' },
      include: {
        modalidades: { orderBy: { criadoEm: 'asc' } },
        inscricoes: { where: { usuarioId }, include: { execucao: true, modalidade: { select: { nome: true } } } },
      },
    });

    return {
      provas: provas.map((p) => ({
        id: p.id,
        nome: p.nome,
        descricao: p.descricao,
        bannerUrl: p.bannerUrl,
        regras: p.regras,
        abrangencia: p.abrangencia,
        valorPacoteCentavos: p.valorPacoteCentavos,
        dataInicio: p.dataInicio.toISOString(),
        dataFim: p.dataFim.toISOString(),
        modalidades: p.modalidades.map(apresentarModalidade),
        minhasInscricoes: p.inscricoes.map(apresentarInscricao),
      })),
    };
  });

  // -------------------------------------------------- detalhe de uma prova
  app.get('/app/provas/:id', async (req) => {
    const usuarioId = req.usuario!.id;
    const { id } = req.params as { id: string };
    if (!(await usuarioFiliado(usuarioId))) throw naoEncontrado('Prova não encontrada');

    const prova = await prisma.provaLiga.findFirst({
      where: { id, ativo: true },
      include: {
        modalidades: { orderBy: { criadoEm: 'asc' } },
        entidades: { select: { entidadeId: true } },
        inscricoes: { where: { usuarioId }, include: { execucao: true, modalidade: { select: { nome: true } } } },
      },
    });
    if (!prova) throw naoEncontrado('Prova não encontrada');

    // Elegibilidade de prova específica: precisa de vínculo com uma das entidades.
    if (prova.abrangencia === 'ESPECIFICA') {
      const entIds = await entidadesDoUsuario(usuarioId);
      const elegivel = prova.entidades.some((e) => entIds.includes(e.entidadeId));
      if (!elegivel) throw naoEncontrado('Prova não encontrada');
    }

    return {
      prova: {
        id: prova.id,
        nome: prova.nome,
        descricao: prova.descricao,
        bannerUrl: prova.bannerUrl,
        regras: prova.regras,
        abrangencia: prova.abrangencia,
        valorPacoteCentavos: prova.valorPacoteCentavos,
        dataInicio: prova.dataInicio.toISOString(),
        dataFim: prova.dataFim.toISOString(),
        modalidades: prova.modalidades.map(apresentarModalidade),
        minhasInscricoes: prova.inscricoes.map(apresentarInscricao),
      },
    };
  });

  // -------------------------------------------------- minhas inscrições
  app.get('/app/provas/inscricoes', async (req) => {
    const usuarioId = req.usuario!.id;
    const inscricoes = await prisma.inscricaoProva.findMany({
      where: { usuarioId },
      orderBy: { criadoEm: 'desc' },
      include: { execucao: true, modalidade: { select: { nome: true } } },
    });
    return { inscricoes: inscricoes.map(apresentarInscricao) };
  });

  // -------------------------------------------------- inscrever numa modalidade
  app.post('/app/provas/inscricoes', async (req) => {
    const usuarioId = req.usuario!.id;
    const d = inscreverProvaSchema.parse(req.body);

    const usuario = await prisma.usuarioApp.findUnique({ where: { id: usuarioId } });
    if (!usuario || !usuario.ativo) throw naoAutorizado();
    if (!(await usuarioFiliado(usuarioId))) throw invalido('filiacao_requerida');

    const modalidade = await prisma.modalidadeProva.findUnique({
      where: { id: d.modalidadeId },
      include: { prova: { include: { entidades: { select: { entidadeId: true } } } } },
    });
    if (!modalidade) throw naoEncontrado('Modalidade não encontrada');
    const prova = modalidade.prova;
    if (!prova.ativo) throw invalido('prova_indisponivel');

    // Elegibilidade (abrangência).
    if (prova.abrangencia === 'ESPECIFICA') {
      const entIds = await entidadesDoUsuario(usuarioId);
      if (!prova.entidades.some((e) => entIds.includes(e.entidadeId))) throw naoAutorizado();
    }

    // Janela: usa a da modalidade quando houver, senão a da prova.
    const agora = new Date();
    const fim = modalidade.dataFim ?? prova.dataFim;
    if (fim < agora) throw invalido('prova_encerrada');

    // Regra de múltiplas inscrições.
    if (!modalidade.permiteMultiplasInscricoes) {
      const existente = await prisma.inscricaoProva.findFirst({
        where: { modalidadeId: modalidade.id, usuarioId, status: { not: 'CANCELADA' } },
      });
      if (existente) throw invalido('ja_inscrito');
    }

    // Cópia imutável do CRAF (exigida sempre). Garante backing ArrayBuffer
    // (Prisma Bytes = Uint8Array<ArrayBuffer>), como no sync de arquivos.
    let crafDados: Uint8Array<ArrayBuffer>;
    try {
      const buf = Buffer.from(d.crafBase64, 'base64');
      crafDados = new Uint8Array(buf.byteLength);
      crafDados.set(buf);
    } catch {
      throw invalido('craf_invalido');
    }
    if (crafDados.byteLength === 0) throw invalido('craf_invalido');
    if (crafDados.byteLength > CRAF_MAX_BYTES) throw invalido('craf_muito_grande');

    const valorCentavos = modalidade.valorCentavos;
    const paga = valorCentavos > 0;
    if (paga && !usuario.celular) throw invalido('celular_requerido');

    // Cria a inscrição + a cópia do CRAF atomicamente.
    const inscricao = await prisma.inscricaoProva.create({
      data: {
        provaId: prova.id,
        modalidadeId: modalidade.id,
        usuarioId,
        armaId: d.armaId,
        armaEspecie: d.armaEspecie ?? null,
        armaCalibre: d.armaCalibre ?? null,
        armaNumeroSerie: d.armaNumeroSerie ?? null,
        crafNumero: d.crafNumero ?? null,
        status: paga ? 'PENDENTE_PAGAMENTO' : 'PAGA',
        valorCentavos,
        pagoEm: paga ? null : agora,
        craf: {
          create: {
            mime: d.crafMime,
            tamanho: crafDados.byteLength,
            dados: crafDados,
            numero: d.crafNumero ?? null,
          },
        },
      },
      include: { execucao: true, modalidade: { select: { nome: true } } },
    });

    // Gratuita: já liberada, sem Asaas.
    if (!paga) return { inscricao: apresentarInscricao(inscricao), invoiceUrl: null };

    // Paga: cria/reaproveita cliente e abre a cobrança (checkout hospedado).
    let asaasCustomerId = usuario.asaasCustomerId;
    if (!asaasCustomerId) {
      const cliente = await criarCliente({
        name: usuario.nome,
        cpfCnpj: usuario.cpf,
        email: usuario.email,
        mobilePhone: usuario.celular!,
      });
      asaasCustomerId = cliente.id;
      await prisma.usuarioApp.update({ where: { id: usuario.id }, data: { asaasCustomerId } });
    }

    try {
      const cobranca = await criarCobranca({
        customer: asaasCustomerId,
        value: valorCentavos / 100,
        description: `${prova.nome} — ${modalidade.nome}`,
        externalReference: inscricao.id,
        dueDate: vencimentoEmDias(3),
      });
      const atualizada = await prisma.inscricaoProva.update({
        where: { id: inscricao.id },
        data: { asaasPaymentId: cobranca.id, invoiceUrl: cobranca.invoiceUrl },
        include: { execucao: true, modalidade: { select: { nome: true } } },
      });
      return { inscricao: apresentarInscricao(atualizada), invoiceUrl: cobranca.invoiceUrl };
    } catch (e) {
      // Falha ao abrir a cobrança: desfaz a inscrição para não deixar lixo pendente.
      await prisma.inscricaoProva.delete({ where: { id: inscricao.id } }).catch(() => {});
      throw e;
    }
  });

  // -------------------------------------------------- cancelar inscrição
  app.delete('/app/provas/inscricoes/:id', async (req, reply) => {
    const usuarioId = req.usuario!.id;
    const { id } = req.params as { id: string };
    const inscricao = await prisma.inscricaoProva.findFirst({ where: { id, usuarioId } });
    if (!inscricao) throw naoEncontrado('Inscrição não encontrada');
    if (inscricao.status === 'PAGA') throw invalido('inscricao_paga');

    if (inscricao.asaasPaymentId) await cancelarCobranca(inscricao.asaasPaymentId);
    await prisma.inscricaoProva.delete({ where: { id: inscricao.id } });
    reply.code(204);
    return null;
  });

  // =================================================== EXECUÇÃO DA PROVA ====
  /** Carrega a execução garantindo que pertence ao usuário autenticado. */
  async function execucaoDoUsuario(execucaoId: string, usuarioId: string) {
    const exec = await prisma.execucaoProva.findUnique({
      where: { id: execucaoId },
      include: { inscricao: true },
    });
    if (!exec || exec.inscricao.usuarioId !== usuarioId) {
      throw naoEncontrado('Execução não encontrada');
    }
    return exec;
  }

  // Inicia a execução: valida liberação e abre a sessão de upload do vídeo.
  app.post('/app/provas/inscricoes/:id/execucao', async (req) => {
    const usuarioId = req.usuario!.id;
    const { id } = req.params as { id: string };
    const d = iniciarExecucaoSchema.parse(req.body);

    const inscricao = await prisma.inscricaoProva.findFirst({
      where: { id, usuarioId },
      include: { modalidade: { include: { prova: true } }, execucao: true },
    });
    if (!inscricao) throw naoEncontrado('Inscrição não encontrada');
    if (inscricao.status !== 'PAGA') throw invalido('inscricao_nao_paga');

    // Janela da prova (modalidade sobrepõe a prova quando definida).
    const agora = new Date();
    const prova = inscricao.modalidade.prova;
    const inicio = inscricao.modalidade.dataInicio ?? prova.dataInicio;
    const fim = inscricao.modalidade.dataFim ?? prova.dataFim;
    if (agora < inicio) throw invalido('prova_nao_iniciada');
    if (agora > fim) throw invalido('prova_encerrada');

    // Uma execução por inscrição: se já existe, devolve-a (idempotente).
    let execucao = inscricao.execucao;
    if (!execucao) {
      execucao = await prisma.execucaoProva.create({
        data: {
          inscricaoId: inscricao.id,
          identificadorAuditoria: gerarIdentificadorAuditoria(),
          realizadaEm: d.realizadaEm ?? agora,
          statusUpload: 'PENDENTE',
        },
      });
    }

    // Abre a sessão de upload resumable (servidor é dono das credenciais).
    let uploadUrl: string | null = null;
    try {
      const sessao = await criarSessaoUpload({
        titulo: execucao.identificadorAuditoria,
        descricao: `Auditoria — ${prova.nome} / ${inscricao.modalidade.nome}`,
        contentLength: d.contentLength,
        mime: d.mime,
      });
      if (sessao) {
        uploadUrl = sessao.uploadUrl;
        execucao = await prisma.execucaoProva.update({
          where: { id: execucao.id },
          data: { statusUpload: 'ENVIANDO' },
        });
      }
    } catch (e) {
      req.log.error({ err: e }, '[provas] falha ao abrir sessão de upload do YouTube');
      // Segue sem URL: o app pode tentar de novo depois (statusUpload PENDENTE).
    }

    return {
      execucao: apresentarExecucao(execucao),
      uploadUrl,
      identificadorAuditoria: execucao.identificadorAuditoria,
    };
  });

  // Confirma o vídeo (o app subiu os bytes direto no YouTube e manda o id).
  app.post('/app/provas/execucoes/:id/video', async (req) => {
    const usuarioId = req.usuario!.id;
    const { id } = req.params as { id: string };
    const d = confirmarVideoSchema.parse(req.body);
    await execucaoDoUsuario(id, usuarioId);

    const execucao = await prisma.execucaoProva.update({
      where: { id },
      data: {
        youtubeVideoId: d.youtubeVideoId,
        youtubeUrl: urlDoVideo(d.youtubeVideoId),
        statusUpload: 'CONCLUIDO',
      },
    });
    // Best-effort: adiciona à playlist privada de auditoria.
    void adicionarNaPlaylist(d.youtubeVideoId).catch((e) =>
      req.log.error({ err: e }, '[provas] falha ao adicionar vídeo à playlist')
    );
    return { execucao: apresentarExecucao(execucao) };
  });

  // Plano B (sem YouTube): o app sobe o vídeo em bytes crus (Content-Type
  // video/mp4). Grava em disco no servidor (pasta pendentes) até a moderação.
  app.post(
    '/app/provas/execucoes/:id/video-arquivo',
    { bodyLimit: MAX_VIDEO_BYTES },
    async (req) => {
      const usuarioId = req.usuario!.id;
      const { id } = req.params as { id: string };
      const exec = await execucaoDoUsuario(id, usuarioId);

      const stream = req.body as import('node:stream').Readable | undefined;
      if (!stream || typeof stream.pipe !== 'function') throw invalido('video_ausente');
      const mime = (req.headers['content-type'] ?? 'video/mp4').split(';')[0].trim();

      let salvo: { arquivo: string; tamanho: number };
      try {
        salvo = await salvarVideoPendente(exec.id, stream, mime);
      } catch (e) {
        if (e instanceof Error && e.message === 'video_muito_grande') {
          throw invalido('video_muito_grande');
        }
        throw e;
      }

      // Reenvio: descarta o arquivo anterior.
      if (exec.videoArquivo && exec.videoArquivo !== salvo.arquivo) {
        await removerVideo(exec.videoArquivo);
      }

      const atualizada = await prisma.execucaoProva.update({
        where: { id: exec.id },
        data: {
          videoArquivo: salvo.arquivo,
          videoTamanho: salvo.tamanho,
          videoMime: mime,
          statusUpload: 'CONCLUIDO',
          videoCompactado: false,
        },
      });
      return { execucao: apresentarExecucao(atualizada) };
    }
  );

  // Envia a foto do alvo: guarda a imagem, roda a contagem por IA (sugestão) e
  // deixa a execução pendente de moderação.
  app.post('/app/provas/execucoes/:id/alvo', async (req) => {
    const usuarioId = req.usuario!.id;
    const { id } = req.params as { id: string };
    const d = enviarAlvoSchema.parse(req.body);
    await execucaoDoUsuario(id, usuarioId);

    let dados: Uint8Array<ArrayBuffer>;
    try {
      const buf = Buffer.from(d.base64, 'base64');
      dados = new Uint8Array(buf.byteLength);
      dados.set(buf);
    } catch {
      throw invalido('alvo_invalido');
    }
    if (dados.byteLength === 0) throw invalido('alvo_invalido');

    const upload = await prisma.upload.create({
      data: { mime: d.mime, tamanho: dados.byteLength, dados },
    });

    // Contagem por IA (sugestão; o moderador confirma depois).
    const analise = await analisarAlvo(d.base64, d.mime).catch(() => null);

    const execucao = await prisma.execucaoProva.update({
      where: { id },
      data: {
        alvoUploadId: upload.id,
        geminiContagem: analise ? JSON.stringify(analise) : null,
        geminiPontuacao: analise ? analise.pontuacaoTotal : null,
        statusModeracao: 'PENDENTE',
      },
    });
    return { execucao: apresentarExecucao(execucao) };
  });

  // Versão BINÁRIA do envio do alvo (bytes crus) — permite barra de progresso no
  // app (upload com acompanhamento), igual ao vídeo. Guarda a imagem + Gemini.
  app.post(
    '/app/provas/execucoes/:id/alvo-arquivo',
    { bodyLimit: 20 * 1024 * 1024 },
    async (req) => {
      const usuarioId = req.usuario!.id;
      const { id } = req.params as { id: string };
      await execucaoDoUsuario(id, usuarioId);

      const stream = req.body as import('node:stream').Readable | undefined;
      if (!stream || typeof stream.pipe !== 'function') throw invalido('alvo_invalido');
      const mime = (req.headers['content-type'] ?? 'image/jpeg').split(';')[0].trim();

      let buf: Buffer;
      try {
        buf = await lerStreamBuffer(stream, 20 * 1024 * 1024);
      } catch (e) {
        if (e instanceof Error && e.message === 'alvo_muito_grande') throw invalido('alvo_muito_grande');
        throw e;
      }
      if (buf.byteLength === 0) throw invalido('alvo_invalido');

      const dados = new Uint8Array(buf.byteLength);
      dados.set(buf);
      const upload = await prisma.upload.create({
        data: { mime, tamanho: dados.byteLength, dados },
      });

      const analise = await analisarAlvo(buf.toString('base64'), mime).catch(() => null);
      const execucao = await prisma.execucaoProva.update({
        where: { id },
        data: {
          alvoUploadId: upload.id,
          geminiContagem: analise ? JSON.stringify(analise) : null,
          geminiPontuacao: analise ? analise.pontuacaoTotal : null,
          statusModeracao: 'PENDENTE',
        },
      });
      return { execucao: apresentarExecucao(execucao) };
    }
  );

  // =================================================== RANKING (app) ========
  app.get('/app/provas/modalidades/:id/ranking', async (req) => {
    const { id } = req.params as { id: string };
    const r = await montarRankingModalidade(id);
    if (!r) throw naoEncontrado('Modalidade não encontrada');
    return r;
  });
}
