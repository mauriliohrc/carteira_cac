import type { FastifyInstance, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import ffmpegStaticImport from 'ffmpeg-static';

// ffmpeg-static exporta o caminho do binário (CJS export=); normaliza o tipo.
const ffmpegPath = ffmpegStaticImport as unknown as string | null;
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { naoEncontrado, conflito } from '../http/erros.js';
import { enviarTextoJid, enviarMidiaJid, numeroParaJid, estaConectado, meuPerfil, pedirHistorico, apagarMensagem } from '../whatsapp/cliente.js';
import { conversaDTO, mensagemDTO, registrarMensagemEnviada, registrarMidiaEnviada, abrirConversa } from '../whatsapp/chat.js';
import { emitirEventoChat } from '../whatsapp/barramento.js';

/** Referência de resposta (quoted) vinda do backoffice: id da mensagem citada. */
interface ResponderA {
  mensagemId?: string;
}

const ROTULO_PREVIEW: Record<string, string> = {
  IMAGEM: '📷 Foto',
  AUDIO: '🎤 Áudio',
  VIDEO: '🎥 Vídeo',
  DOCUMENTO: '📄 Documento',
  STICKER: 'Figurinha',
};

/** Resumo curto de uma mensagem para a citação (resposta). */
function previewMsg(m: { tipo: string; texto: string | null }): string {
  if (m.texto?.trim()) return m.texto.slice(0, 120);
  return ROTULO_PREVIEW[m.tipo] ?? 'Mensagem';
}

/**
 * Resolve a citação (quoted) e os metadados de resposta a partir do id da
 * mensagem citada, dentro da mesma conversa. Retorna undefined se não resolver.
 */
async function resolverResposta(conversaId: string, responderA?: ResponderA) {
  if (!responderA?.mensagemId) return undefined;
  const ref = await prisma.mensagemWhats.findFirst({
    where: { id: responderA.mensagemId, conversaId },
    select: { waId: true, texto: true, tipo: true, direcao: true, remetente: true },
  });
  if (!ref?.waId) return undefined;
  const preview = previewMsg(ref);
  return {
    quoted: { waId: ref.waId, texto: preview, fromMe: ref.direcao === 'SAIDA' },
    extra: {
      respostaId: ref.waId,
      respostaTexto: preview,
      respostaRemetente: ref.direcao === 'SAIDA' ? 'Você' : ref.remetente ?? null,
    },
  };
}

const TETO_ENVIO = 16 * 1024 * 1024;
function tipoMidia(mime: string): 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' {
  if (mime.startsWith('image/')) return 'IMAGEM';
  if (mime.startsWith('audio/')) return 'AUDIO';
  if (mime.startsWith('video/')) return 'VIDEO';
  return 'DOCUMENTO';
}

/** Nome do operador (admin logado), para assinar mensagens manuais. */
async function nomeOperador(req: FastifyRequest): Promise<string | null> {
  const id = req.usuario?.id;
  if (!id) return null;
  const a = await prisma.usuarioAdmin.findUnique({ where: { id }, select: { nome: true } });
  return a?.nome ?? null;
}

/** Prefixa a mensagem manual com o nome do operador: "Nome:\n\n<texto>". */
function assinar(nome: string | null, texto: string): string {
  const n = nome?.trim();
  return n ? `${n}:\n\n${texto}` : texto;
}

/** Converte áudio (ex.: webm/opus do navegador) para ogg/opus que o WhatsApp toca. */
function converterOggOpus(input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('ffmpeg indisponível'));
    const ff = spawn(ffmpegPath, ['-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1', '-f', 'ogg', 'pipe:1']);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    ff.stdout.on('data', (d) => out.push(d));
    ff.stderr.on('data', (d) => err.push(d));
    ff.on('error', reject);
    ff.stdin.on('error', () => {});
    ff.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg ${code}: ${Buffer.concat(err).toString().slice(-200)}`))
    );
    ff.stdin.write(input);
    ff.stdin.end();
  });
}

/**
 * Nota de voz (ptt) exige `seconds` (duração) E `waveform` (64 amostras 0–100).
 * O baileys até tenta calcular isso sozinho, mas o waveform depende do pacote
 * opcional `audio-decode`, que NÃO está instalado — então a nota de voz ia sem
 * waveform e o WhatsApp não baixava/reproduzia a mídia. Aqui decodificamos o
 * áudio para PCM com o ffmpeg (já presente) e calculamos ambos nós mesmos,
 * passando-os prontos ao baileys. Espelha o algoritmo do baileys (getAudioWaveform).
 */
const PCM_HZ = 8000; // taxa baixa basta p/ duração e p/ 64 blocos de waveform
function analisarVoz(ogg: Buffer): Promise<{ seconds: number; waveform: Uint8Array }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('ffmpeg indisponível'));
    const ff = spawn(ffmpegPath, ['-i', 'pipe:0', '-ac', '1', '-ar', String(PCM_HZ), '-f', 'f32le', 'pipe:1']);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    ff.stdout.on('data', (d) => out.push(d));
    ff.stderr.on('data', (d) => err.push(d));
    ff.on('error', reject);
    ff.stdin.on('error', () => {});
    ff.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg ${code}: ${Buffer.concat(err).toString().slice(-200)}`));
      const pcm = Buffer.concat(out);
      const n = Math.floor(pcm.length / 4);
      const seconds = Math.max(1, Math.round(n / PCM_HZ));
      // Waveform: 64 blocos, média do |amplitude|, normalizada pelo pico, 0–100.
      const amostras = 64;
      const bloco = Math.max(1, Math.floor(n / amostras));
      const medias: number[] = [];
      for (let i = 0; i < amostras; i++) {
        let soma = 0;
        const inicio = bloco * i;
        for (let j = 0; j < bloco && inicio + j < n; j++) soma += Math.abs(pcm.readFloatLE((inicio + j) * 4));
        medias.push(soma / bloco);
      }
      const pico = Math.max(...medias, 1e-6);
      const waveform = new Uint8Array(medias.map((m) => Math.max(0, Math.min(100, Math.floor((m / pico) * 100)))));
      resolve({ seconds, waveform });
    });
    ff.stdin.write(ogg);
    ff.stdin.end();
  });
}

// Campos da mensagem para o backoffice (NUNCA traz os bytes da mídia aqui —
// eles são servidos sob demanda por /midia/:id).
const SELECT_MSG = {
  id: true,
  conversaId: true,
  waId: true,
  direcao: true,
  tipo: true,
  texto: true,
  midiaMime: true,
  midiaNome: true,
  status: true,
  remetente: true,
  apagada: true,
  editada: true,
  encaminhada: true,
  respostaId: true,
  respostaTexto: true,
  respostaRemetente: true,
  timestamp: true,
} as const;

type MsgSelecionada = Prisma.MensagemWhatsGetPayload<{ select: typeof SELECT_MSG }>;

function msgDTO(m: MsgSelecionada) {
  return {
    id: m.id,
    conversaId: m.conversaId,
    direcao: m.direcao,
    tipo: m.tipo,
    texto: m.texto,
    temMidia: !!m.midiaMime,
    midiaMime: m.midiaMime,
    midiaNome: m.midiaNome,
    status: m.status,
    remetente: m.remetente,
    apagada: m.apagada,
    editada: m.editada,
    encaminhada: m.encaminhada,
    respostaId: m.respostaId,
    respostaTexto: m.respostaTexto,
    respostaRemetente: m.respostaRemetente,
    timestamp: m.timestamp,
  };
}

/**
 * Chat de WhatsApp no backoffice ("WhatsApp Web" do Carteira CAC): lista de
 * conversas, histórico, envio de texto e entrega de mídia recebida. O tempo real
 * (mensagens novas) chega pelo stream em `whatsStream.ts`.
 */
export async function rotasWhatsChatAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  // Lista de conversas (ordenadas pela última mensagem).
  app.get('/api/admin/whatsapp/conversas', async (req) => {
    const q = req.query as { busca?: string; pagina?: string; limite?: string; naoLidas?: string; tipo?: string };
    const pagina = Math.max(1, Number(q.pagina) || 1);
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 40));
    const busca = (q.busca ?? '').trim();

    const where: Prisma.ConversaWhatsWhereInput = {};
    if (busca) where.OR = [{ nome: { contains: busca } }, { celular: { contains: busca.replace(/\D/g, '') || busca } }];
    if (q.naoLidas === '1') where.naoLidas = { gt: 0 };
    // Separa atendimentos (1:1) de grupos. Default = só diretos, para os grupos
    // que o operador entra pelo celular não poluírem a lista de atendimento.
    if (q.tipo === 'grupos') where.jid = { endsWith: '@g.us' };
    else if (q.tipo !== 'todos') where.jid = { not: { endsWith: '@g.us' } };

    const [total, conversas] = await Promise.all([
      prisma.conversaWhats.count({ where }),
      prisma.conversaWhats.findMany({
        where,
        orderBy: [{ ultimaMensagemEm: 'desc' }, { criadoEm: 'desc' }],
        skip: (pagina - 1) * limite,
        take: limite,
      }),
    ]);

    return {
      conversas: conversas.map(conversaDTO),
      total,
      pagina,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
      conectado: estaConectado(),
    };
  });

  // Histórico de uma conversa (mais antigas antes do cursor `antesDe`).
  app.get('/api/admin/whatsapp/conversas/:id/mensagens', async (req) => {
    const { id } = req.params as { id: string };
    const q = req.query as { antesDe?: string; limite?: string };
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 40));
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');

    const where: Prisma.MensagemWhatsWhereInput = { conversaId: id };
    if (q.antesDe) where.timestamp = { lt: new Date(q.antesDe) };

    // Pega as mais recentes (desc) e devolve em ordem cronológica (asc).
    const linhas = await prisma.mensagemWhats.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: limite,
      select: SELECT_MSG,
    });
    return {
      conversa: conversaDTO(conversa),
      mensagens: linhas.reverse().map(msgDTO),
      temMais: linhas.length === limite,
    };
  });

  // Envia uma mensagem de texto para a conversa.
  app.post('/api/admin/whatsapp/conversas/:id/enviar', async (req) => {
    const { id } = req.params as { id: string };
    const { texto, responderA } = (req.body ?? {}) as { texto?: string; responderA?: ResponderA };
    const corpo = (texto ?? '').trim();
    if (!corpo) throw conflito('Mensagem vazia');
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');

    const resp = await resolverResposta(id, responderA);
    const corpoAssinado = assinar(await nomeOperador(req), corpo);
    const waId = await enviarTextoJid(conversa.jid, corpoAssinado, resp?.quoted);
    const r = await registrarMensagemEnviada(conversa.jid, corpoAssinado, waId, undefined, resp?.extra);
    return { ok: true, mensagem: r.mensagem, conversa: r.conversa };
  });

  // Abre (ou cria) uma conversa por número SEM enviar — a tela de chat normal
  // abre já na conversa, pronta para digitar.
  app.post('/api/admin/whatsapp/conversas/abrir', async (req) => {
    const { celular } = (req.body ?? {}) as { celular?: string };
    const num = (celular ?? '').replace(/\D/g, '');
    if (num.length < 10) throw conflito('Celular inválido');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const jid = await numeroParaJid(num);
    if (!jid) throw conflito('Número sem WhatsApp');
    const conversa = await abrirConversa(jid);
    return { ok: true, conversa };
  });

  // (Legado) Inicia uma conversa nova por número enviando a 1ª mensagem.
  app.post('/api/admin/whatsapp/conversas/iniciar', async (req) => {
    const { celular, texto } = (req.body ?? {}) as { celular?: string; texto?: string };
    const num = (celular ?? '').replace(/\D/g, '');
    const corpo = (texto ?? '').trim();
    if (num.length < 10) throw conflito('Celular inválido');
    if (!corpo) throw conflito('Mensagem vazia');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');

    const jid = await numeroParaJid(num);
    if (!jid) throw conflito('Número sem WhatsApp');
    const corpoAssinado = assinar(await nomeOperador(req), corpo);
    const waId = await enviarTextoJid(jid, corpoAssinado);
    const r = await registrarMensagemEnviada(jid, corpoAssinado, waId);
    return { ok: true, conversa: r.conversa, mensagem: r.mensagem };
  });

  // Envia mídia (foto/áudio/vídeo/documento) para a conversa.
  app.post('/api/admin/whatsapp/conversas/:id/enviar-midia', async (req) => {
    const { id } = req.params as { id: string };
    const { dadosBase64, mime, nome, caption, ptt, responderA } = (req.body ?? {}) as {
      dadosBase64?: string;
      mime?: string;
      nome?: string;
      caption?: string;
      ptt?: boolean;
      responderA?: ResponderA;
    };
    if (!dadosBase64 || !mime) throw conflito('Mídia inválida');
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    let buffer: Buffer = Buffer.from(dadosBase64, 'base64');
    if (buffer.length === 0) throw conflito('Arquivo vazio');
    if (buffer.length > TETO_ENVIO) throw conflito('Arquivo muito grande (máx. 16 MB)');
    const tipo = tipoMidia(mime);
    let mimeFinal = mime;
    let seconds: number | undefined;
    let waveform: Uint8Array | undefined;
    // Áudio: converte para ogg/opus (o WhatsApp não toca webm do navegador) e
    // calcula duração + waveform (sem eles a nota de voz não baixa no celular).
    if (tipo === 'AUDIO') {
      try {
        buffer = await converterOggOpus(buffer);
        mimeFinal = 'audio/ogg; codecs=opus';
      } catch (e) {
        // NÃO enviar o áudio cru: sairia como mídia quebrada. Falha explícita.
        req.log.error({ e }, 'falha ao converter áudio');
        throw conflito('Não foi possível processar o áudio para envio.');
      }
      try {
        ({ seconds, waveform } = await analisarVoz(buffer));
      } catch (e) {
        // Sem waveform o envio ainda vai, mas registramos para investigar.
        req.log.warn({ e }, 'falha ao calcular duração/waveform do áudio');
      }
    }
    // Legenda assinada com o nome do operador (mensagem manual).
    const cap = caption?.trim() ? assinar(await nomeOperador(req), caption.trim()) : caption;
    const resp = await resolverResposta(id, responderA);
    const waId = await enviarMidiaJid(conversa.jid, { tipo, buffer, mime: mimeFinal, nome, caption: cap, ptt, seconds, waveform }, resp?.quoted);
    const r = await registrarMidiaEnviada(conversa.jid, { tipo, buffer, mime: mimeFinal, nome, caption: cap }, waId, undefined, resp?.extra);
    return { ok: true, mensagem: r.mensagem, conversa: r.conversa };
  });

  // Número e foto do próprio WhatsApp do Carteira CAC (para avatar nas bolhas).
  app.get('/api/admin/whatsapp/eu', async () => {
    return meuPerfil();
  });

  // Total de mensagens não lidas (badge no menu do backoffice).
  app.get('/api/admin/whatsapp/nao-lidas', async () => {
    // Badge do menu conta só atendimentos (1:1); grupos têm aba própria e não
    // devem inflar o contador com o volume alto de mensagens de grupo.
    const r = await prisma.conversaWhats.aggregate({
      _sum: { naoLidas: true },
      where: { jid: { not: { endsWith: '@g.us' } } },
    });
    return { total: r._sum.naoLidas ?? 0 };
  });

  // Pede ao WhatsApp mensagens mais antigas (on-demand). Chegam pelo
  // messaging-history.set e são importadas; o front recarrega depois.
  app.post('/api/admin/whatsapp/conversas/:id/historico', async (req) => {
    const { id } = req.params as { id: string };
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const oldest = await prisma.mensagemWhats.findFirst({
      where: { conversaId: id, waId: { not: null } },
      orderBy: { timestamp: 'asc' },
      select: { waId: true, direcao: true, timestamp: true },
    });
    if (!oldest?.waId) throw conflito('Sem mensagem para ancorar o histórico');
    await pedirHistorico(conversa.jid, oldest.waId, oldest.direcao === 'SAIDA', Math.floor(oldest.timestamp.getTime() / 1000), 50);
    return { ok: true };
  });

  // Marca a conversa como lida (zera o contador de não-lidas). Emite o evento
  // para o stream — o badge do menu some ao vivo em todas as abas abertas.
  app.post('/api/admin/whatsapp/conversas/:id/lida', async (req) => {
    const { id } = req.params as { id: string };
    const conversa = await prisma.conversaWhats.findUnique({ where: { id }, select: { id: true } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    const atual = await prisma.conversaWhats.update({ where: { id }, data: { naoLidas: 0 } });
    emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(atual) });
    return { ok: true };
  });

  // Apaga uma mensagem para todos (revoke no WhatsApp) e sinaliza na conversa.
  app.post('/api/admin/whatsapp/conversas/:id/mensagens/:msgId/apagar', async (req) => {
    const { id, msgId } = req.params as { id: string; msgId: string };
    const conversa = await prisma.conversaWhats.findUnique({ where: { id }, select: { id: true, jid: true } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    const msg = await prisma.mensagemWhats.findFirst({ where: { id: msgId, conversaId: id }, select: { id: true, waId: true, direcao: true } });
    if (!msg) throw naoEncontrado('Mensagem não encontrada');
    if (!msg.waId) throw conflito('Mensagem sem referência no WhatsApp');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    await apagarMensagem(conversa.jid, msg.waId, msg.direcao === 'SAIDA');
    const atual = await prisma.mensagemWhats.update({ where: { id: msg.id }, data: { apagada: true }, select: SELECT_MSG });
    emitirEventoChat({ tipo: 'mensagem-alterada', conversaId: id, mensagem: msgDTO(atual) });
    return { ok: true, mensagem: msgDTO(atual) };
  });

  // Encaminha uma mensagem (texto ou mídia) para outra conversa.
  app.post('/api/admin/whatsapp/conversas/:id/encaminhar', async (req) => {
    const { id } = req.params as { id: string };
    const { mensagemId, paraConversaId } = (req.body ?? {}) as { mensagemId?: string; paraConversaId?: string };
    if (!mensagemId || !paraConversaId) throw conflito('Dados incompletos');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const origem = await prisma.mensagemWhats.findFirst({ where: { id: mensagemId, conversaId: id } });
    if (!origem) throw naoEncontrado('Mensagem não encontrada');
    if (origem.apagada) throw conflito('Mensagem apagada não pode ser encaminhada');
    const destino = await prisma.conversaWhats.findUnique({ where: { id: paraConversaId } });
    if (!destino) throw naoEncontrado('Conversa de destino não encontrada');

    if (origem.tipo === 'TEXTO') {
      const corpo = origem.texto ?? '';
      if (!corpo.trim()) throw conflito('Mensagem vazia');
      const waId = await enviarTextoJid(destino.jid, corpo);
      const r = await registrarMensagemEnviada(destino.jid, corpo, waId, undefined, { encaminhada: true });
      return { ok: true, conversa: r.conversa, mensagem: r.mensagem };
    }

    // Mídia: reenvia os bytes guardados no banco (sem depender do proto original).
    if (!origem.midiaDados || !origem.midiaMime) throw conflito('Mídia indisponível para encaminhar');
    const tipo = tipoMidia(origem.midiaMime);
    const buffer = Buffer.from(origem.midiaDados);
    const waId = await enviarMidiaJid(destino.jid, { tipo, buffer, mime: origem.midiaMime, nome: origem.midiaNome ?? undefined, caption: origem.texto ?? undefined });
    const r = await registrarMidiaEnviada(destino.jid, { tipo, buffer, mime: origem.midiaMime, nome: origem.midiaNome, caption: origem.texto }, waId, undefined, { encaminhada: true });
    return { ok: true, conversa: r.conversa, mensagem: r.mensagem };
  });
  // A entrega da mídia (/midia/:id) fica em whatsStream.ts: é autenticada por
  // ?token= na query para poder ser carregada por <img>/<audio>/<video>.
}
