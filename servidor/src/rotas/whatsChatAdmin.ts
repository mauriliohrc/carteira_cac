import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { naoEncontrado, conflito } from '../http/erros.js';
import { enviarTextoJid, enviarMidiaJid, numeroParaJid, estaConectado, meuPerfil } from '../whatsapp/cliente.js';
import { conversaDTO, registrarMensagemEnviada, registrarMidiaEnviada } from '../whatsapp/chat.js';

const TETO_ENVIO = 16 * 1024 * 1024;
function tipoMidia(mime: string): 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' {
  if (mime.startsWith('image/')) return 'IMAGEM';
  if (mime.startsWith('audio/')) return 'AUDIO';
  if (mime.startsWith('video/')) return 'VIDEO';
  return 'DOCUMENTO';
}

// Campos da mensagem para o backoffice (NUNCA traz os bytes da mídia aqui —
// eles são servidos sob demanda por /midia/:id).
const SELECT_MSG = {
  id: true,
  conversaId: true,
  direcao: true,
  tipo: true,
  texto: true,
  midiaMime: true,
  midiaNome: true,
  status: true,
  remetente: true,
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
    const q = req.query as { busca?: string; pagina?: string; limite?: string };
    const pagina = Math.max(1, Number(q.pagina) || 1);
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 40));
    const busca = (q.busca ?? '').trim();

    const where: Prisma.ConversaWhatsWhereInput = busca
      ? { OR: [{ nome: { contains: busca } }, { celular: { contains: busca.replace(/\D/g, '') || busca } }] }
      : {};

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
    const { texto } = (req.body ?? {}) as { texto?: string };
    const corpo = (texto ?? '').trim();
    if (!corpo) throw conflito('Mensagem vazia');
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');

    const waId = await enviarTextoJid(conversa.jid, corpo);
    const r = await registrarMensagemEnviada(conversa.jid, corpo, waId);
    return { ok: true, mensagem: r.mensagem, conversa: r.conversa };
  });

  // Inicia uma conversa nova por número (resolve o JID e envia).
  app.post('/api/admin/whatsapp/conversas/iniciar', async (req) => {
    const { celular, texto } = (req.body ?? {}) as { celular?: string; texto?: string };
    const num = (celular ?? '').replace(/\D/g, '');
    const corpo = (texto ?? '').trim();
    if (num.length < 10) throw conflito('Celular inválido');
    if (!corpo) throw conflito('Mensagem vazia');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');

    const jid = await numeroParaJid(num);
    if (!jid) throw conflito('Número sem WhatsApp');
    const waId = await enviarTextoJid(jid, corpo);
    const r = await registrarMensagemEnviada(jid, corpo, waId);
    return { ok: true, conversa: r.conversa, mensagem: r.mensagem };
  });

  // Envia mídia (foto/áudio/vídeo/documento) para a conversa.
  app.post('/api/admin/whatsapp/conversas/:id/enviar-midia', async (req) => {
    const { id } = req.params as { id: string };
    const { dadosBase64, mime, nome, caption, ptt } = (req.body ?? {}) as {
      dadosBase64?: string;
      mime?: string;
      nome?: string;
      caption?: string;
      ptt?: boolean;
    };
    if (!dadosBase64 || !mime) throw conflito('Mídia inválida');
    const conversa = await prisma.conversaWhats.findUnique({ where: { id } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const buffer = Buffer.from(dadosBase64, 'base64');
    if (buffer.length === 0) throw conflito('Arquivo vazio');
    if (buffer.length > TETO_ENVIO) throw conflito('Arquivo muito grande (máx. 16 MB)');
    const tipo = tipoMidia(mime);
    const waId = await enviarMidiaJid(conversa.jid, { tipo, buffer, mime, nome, caption, ptt });
    const r = await registrarMidiaEnviada(conversa.jid, { tipo, buffer, mime, nome, caption }, waId);
    return { ok: true, mensagem: r.mensagem, conversa: r.conversa };
  });

  // Número e foto do próprio WhatsApp do Carteira CAC (para avatar nas bolhas).
  app.get('/api/admin/whatsapp/eu', async () => {
    return meuPerfil();
  });

  // Total de mensagens não lidas (badge no menu do backoffice).
  app.get('/api/admin/whatsapp/nao-lidas', async () => {
    const r = await prisma.conversaWhats.aggregate({ _sum: { naoLidas: true } });
    return { total: r._sum.naoLidas ?? 0 };
  });

  // Marca a conversa como lida (zera o contador de não-lidas).
  app.post('/api/admin/whatsapp/conversas/:id/lida', async (req) => {
    const { id } = req.params as { id: string };
    const conversa = await prisma.conversaWhats.findUnique({ where: { id }, select: { id: true } });
    if (!conversa) throw naoEncontrado('Conversa não encontrada');
    await prisma.conversaWhats.update({ where: { id }, data: { naoLidas: 0 } });
    return { ok: true };
  });
  // A entrega da mídia (/midia/:id) fica em whatsStream.ts: é autenticada por
  // ?token= na query para poder ser carregada por <img>/<audio>/<video>.
}
