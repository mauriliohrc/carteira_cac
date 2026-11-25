import {
  downloadMediaMessage,
  type WASocket,
  type WAMessage,
  type WAMessageContent,
} from 'baileys';
import pino from 'pino';
import { prisma } from '../db/cliente.js';
import type { ConversaWhats, MensagemWhats } from '@prisma/client';
import { emitirEventoChat } from './barramento.js';
import { obterSock } from './cliente.js';

/**
 * Espelhamento das conversas de WhatsApp para o backoffice (o "WhatsApp Web" do
 * Carteira CAC). Recebe as mensagens do socket Baileys, persiste (daqui pra
 * frente) e emite eventos para o stream em tempo real. Mídia recebida é baixada
 * e guardada em base64 (LONGBLOB) no banco. Só conversas 1:1 nesta fase.
 */

const logger = pino({ level: 'silent' });
// Teto de mídia que baixamos para o banco (evita inchar o MySQL com vídeo grande).
const TETO_MIDIA = 20 * 1024 * 1024;

type TipoMsg = 'TEXTO' | 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' | 'STICKER' | 'OUTRO';

interface Conteudo {
  tipo: TipoMsg;
  texto: string | null;
  mime?: string | null;
  nome?: string | null;
  tamanho?: number;
}

function paraNumero(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toNumber?: () => number }).toNumber === 'function') {
    try {
      return (v as { toNumber: () => number }).toNumber();
    } catch {
      return 0;
    }
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Remove camadas de embrulho (ephemeral, viewOnce, documentWithCaption). */
function desembrulhar(m: WAMessageContent | null | undefined): WAMessageContent | null | undefined {
  let x = m;
  x = x?.ephemeralMessage?.message ?? x;
  x = x?.viewOnceMessage?.message ?? x?.viewOnceMessageV2?.message ?? x?.viewOnceMessageV2Extension?.message ?? x;
  x = x?.documentWithCaptionMessage?.message ?? x;
  return x;
}

function extrairConteudo(message: WAMessageContent | null | undefined): Conteudo | null {
  const m = desembrulhar(message);
  if (!m) return null;
  if (m.conversation) return { tipo: 'TEXTO', texto: m.conversation };
  if (m.extendedTextMessage?.text) return { tipo: 'TEXTO', texto: m.extendedTextMessage.text };
  if (m.imageMessage)
    return { tipo: 'IMAGEM', texto: m.imageMessage.caption ?? null, mime: m.imageMessage.mimetype, tamanho: paraNumero(m.imageMessage.fileLength) };
  if (m.stickerMessage)
    return { tipo: 'STICKER', texto: null, mime: m.stickerMessage.mimetype ?? 'image/webp', tamanho: paraNumero(m.stickerMessage.fileLength) };
  if (m.audioMessage)
    return { tipo: 'AUDIO', texto: null, mime: m.audioMessage.mimetype ?? 'audio/ogg', tamanho: paraNumero(m.audioMessage.fileLength) };
  if (m.videoMessage)
    return { tipo: 'VIDEO', texto: m.videoMessage.caption ?? null, mime: m.videoMessage.mimetype, tamanho: paraNumero(m.videoMessage.fileLength) };
  if (m.documentMessage)
    return {
      tipo: 'DOCUMENTO',
      texto: m.documentMessage.caption ?? null,
      mime: m.documentMessage.mimetype,
      nome: m.documentMessage.fileName ?? null,
      tamanho: paraNumero(m.documentMessage.fileLength),
    };
  return { tipo: 'OUTRO', texto: null };
}

const ROTULO_MIDIA: Record<TipoMsg, string> = {
  TEXTO: '',
  IMAGEM: '📷 Foto',
  AUDIO: '🎤 Áudio',
  VIDEO: '🎥 Vídeo',
  DOCUMENTO: '📄 Documento',
  STICKER: 'Figurinha',
  OUTRO: 'Mensagem',
};

function previewDe(c: Conteudo): string {
  if (c.tipo === 'TEXTO') return (c.texto ?? '').slice(0, 120);
  const base = ROTULO_MIDIA[c.tipo] || 'Mensagem';
  return c.texto ? `${base}: ${c.texto.slice(0, 100)}` : base;
}

const TEM_MIDIA = new Set<TipoMsg>(['IMAGEM', 'AUDIO', 'VIDEO', 'DOCUMENTO', 'STICKER']);

async function baixarMidia(
  sock: WASocket,
  msg: WAMessage,
  c: Conteudo
): Promise<{ buffer: Buffer; mime: string } | null> {
  if (c.tamanho && c.tamanho > TETO_MIDIA) return null;
  try {
    const buffer = (await downloadMediaMessage(msg, 'buffer', {}, {
      logger,
      reuploadRequest: sock.updateMediaMessage,
    })) as Buffer;
    if (!buffer || buffer.length > TETO_MIDIA) return null;
    return { buffer, mime: c.mime ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

async function upsertConversa(
  jid: string,
  dados: { nome?: string | null; preview: string; timestamp: Date; incNaoLidas: boolean }
): Promise<ConversaWhats> {
  const celular = jid.split('@')[0].replace(/\D/g, '');
  return prisma.conversaWhats.upsert({
    where: { jid },
    create: {
      jid,
      celular,
      nome: dados.nome ?? null,
      ultimaPreview: dados.preview,
      ultimaMensagemEm: dados.timestamp,
      naoLidas: dados.incNaoLidas ? 1 : 0,
    },
    update: {
      ultimaPreview: dados.preview,
      ultimaMensagemEm: dados.timestamp,
      ...(dados.nome ? { nome: dados.nome } : {}),
      ...(dados.incNaoLidas ? { naoLidas: { increment: 1 } } : {}),
    },
  });
}

// ------------------------------------------------------------------- DTOs
export function conversaDTO(c: ConversaWhats) {
  return {
    id: c.id,
    jid: c.jid,
    celular: c.celular,
    nome: c.nome,
    fotoUrl: c.fotoUrl,
    ultimaPreview: c.ultimaPreview,
    ultimaMensagemEm: c.ultimaMensagemEm,
    naoLidas: c.naoLidas,
    usuarioId: c.usuarioId,
  };
}

// Foto de perfil: busca sob demanda e guarda a URL. Throttle por processo para
// não repetir a busca de quem oculta a foto. Best-effort, nunca lança.
const fotoTentada = new Set<string>();
async function talvezAtualizarFoto(conversa: ConversaWhats): Promise<void> {
  if (conversa.fotoUrl || fotoTentada.has(conversa.jid)) return;
  fotoTentada.add(conversa.jid);
  const sock = obterSock();
  if (!sock) return;
  try {
    const url = await sock.profilePictureUrl(conversa.jid, 'image');
    if (url) {
      const atual = await prisma.conversaWhats.update({
        where: { id: conversa.id },
        data: { fotoUrl: url },
      });
      emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(atual) });
    }
  } catch {
    /* contato pode ocultar a foto de perfil */
  }
}

export function mensagemDTO(m: MensagemWhats) {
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
    timestamp: m.timestamp,
  };
}

// ------------------------------------------------- recebimento (inbound)
async function processarMensagem(sock: WASocket, msg: WAMessage): Promise<void> {
  try {
    const jid = msg.key?.remoteJid;
    // Só conversas 1:1 (ignora grupos @g.us, status@broadcast, etc.).
    if (!jid || !jid.endsWith('@s.whatsapp.net')) return;
    if (!msg.message) return;

    const waId = msg.key.id ?? null;
    if (waId) {
      const existe = await prisma.mensagemWhats.findFirst({ where: { waId }, select: { id: true } });
      if (existe) return; // eco do nosso próprio envio ou duplicata
    }

    const conteudo = extrairConteudo(msg.message);
    if (!conteudo) return;

    const fromMe = !!msg.key.fromMe;
    const ts = new Date(paraNumero(msg.messageTimestamp) * 1000 || Date.now());
    const nome = !fromMe ? msg.pushName ?? null : null;

    let midia: { buffer: Buffer; mime: string } | null = null;
    if (TEM_MIDIA.has(conteudo.tipo)) midia = await baixarMidia(sock, msg, conteudo);

    const conversa = await upsertConversa(jid, {
      nome,
      preview: previewDe(conteudo),
      timestamp: ts,
      incNaoLidas: !fromMe,
    });

    const criada = await prisma.mensagemWhats.create({
      data: {
        conversaId: conversa.id,
        waId,
        direcao: fromMe ? 'SAIDA' : 'ENTRADA',
        tipo: conteudo.tipo,
        texto: conteudo.texto ?? null,
        midiaDados: midia ? new Uint8Array(midia.buffer) : null,
        midiaMime: midia?.mime ?? null,
        midiaNome: conteudo.nome ?? null,
        status: fromMe ? 'ENVIADA' : null,
        remetente: nome,
        timestamp: ts,
      },
    });

    emitirEventoChat({ tipo: 'mensagem', conversaId: conversa.id, mensagem: mensagemDTO(criada) });
    emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(conversa) });
    void talvezAtualizarFoto(conversa);
  } catch (e) {
    // Nunca derrubar o socket por causa do espelhamento de chat.
    console.error('[chat] erro ao processar mensagem recebida', e);
  }
}

/** Liga o listener de mensagens recebidas ao socket (chamado em cada iniciar()). */
export function conectarListenersChat(sock: WASocket): void {
  sock.ev.on('messages.upsert', async (ev) => {
    if (ev.type !== 'notify') return;
    for (const msg of ev.messages) await processarMensagem(sock, msg);
  });
}

// ------------------------------------------------- envio pelo backoffice
/**
 * Persiste e emite uma mensagem de TEXTO enviada pelo backoffice OU por
 * campanha/automação. `nome` (quando conhecido) nomeia a conversa.
 */
export async function registrarMensagemEnviada(
  jid: string,
  texto: string,
  waId: string | null,
  nome?: string | null
) {
  const ts = new Date();
  const conversa = await upsertConversa(jid, {
    nome: nome ?? undefined,
    preview: texto.slice(0, 120),
    timestamp: ts,
    incNaoLidas: false,
  });
  const criada = await prisma.mensagemWhats.create({
    data: {
      conversaId: conversa.id,
      waId,
      direcao: 'SAIDA',
      tipo: 'TEXTO',
      texto,
      status: 'ENVIADA',
      timestamp: ts,
    },
  });
  emitirEventoChat({ tipo: 'mensagem', conversaId: conversa.id, mensagem: mensagemDTO(criada) });
  emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(conversa) });
  void talvezAtualizarFoto(conversa);
  return { conversa: conversaDTO(conversa), mensagem: mensagemDTO(criada) };
}
