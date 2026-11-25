import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebSocket } from '@fastify/websocket';
import { prisma } from '../db/cliente.js';
import { verificarToken } from '../auth/token.js';
import { barramentoChat } from '../whatsapp/barramento.js';

/** Lê o token admin do header Authorization OU da query `?token=`. */
function tokenDaRequisicao(req: FastifyRequest): string {
  const cab = req.headers.authorization;
  if (cab?.startsWith('Bearer ')) return cab.slice(7).trim();
  return (req.query as { token?: string }).token ?? '';
}

/**
 * Stream de tempo real do chat de WhatsApp para o backoffice (WebSocket).
 * Autenticado por `?token=<jwt admin>` na query — o WebSocket do navegador não
 * manda header Authorization, então o token viaja na URL (HTTPS). Fica FORA do
 * `exigirAdmin()` justamente por isso. Repassa cada evento do barramento de chat.
 */
export async function rotasWhatsStream(app: FastifyInstance) {
  app.get('/api/admin/whatsapp/stream', { websocket: true }, (socket: WebSocket, req) => {
    const token = (req.query as { token?: string }).token ?? '';
    try {
      verificarToken(token, 'ADMIN');
    } catch {
      socket.close(1008, 'nao autorizado');
      return;
    }

    const enviar = (evento: unknown) => {
      try {
        socket.send(JSON.stringify(evento));
      } catch {
        /* socket pode ter caído */
      }
    };
    barramentoChat.on('evento', enviar);

    // Mantém a conexão viva e detecta sockets mortos.
    const ping = setInterval(() => {
      try {
        socket.ping();
      } catch {
        /* ignore */
      }
    }, 25000);

    const encerrar = () => {
      clearInterval(ping);
      barramentoChat.off('evento', enviar);
    };
    socket.on('close', encerrar);
    socket.on('error', encerrar);

    // Confirma a abertura.
    enviar({ tipo: 'pronto' });
  });

  // Entrega a mídia de uma mensagem (guardada em base64 no banco). Autenticada
  // por ?token= para poder ser carregada por <img>/<audio>/<video>/<a>.
  app.get('/api/admin/whatsapp/midia/:mensagemId', async (req, reply) => {
    try {
      verificarToken(tokenDaRequisicao(req), 'ADMIN');
    } catch {
      return reply.code(401).send({ erro: 'Token inválido ou ausente' });
    }
    const { mensagemId } = req.params as { mensagemId: string };
    const m = await prisma.mensagemWhats.findUnique({
      where: { id: mensagemId },
      select: { midiaDados: true, midiaMime: true, midiaNome: true },
    });
    if (!m || !m.midiaDados) return reply.code(404).send({ erro: 'Mídia não encontrada' });
    reply
      .header('Content-Type', m.midiaMime ?? 'application/octet-stream')
      .header('Cache-Control', 'private, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff');
    if (m.midiaNome) reply.header('Content-Disposition', `inline; filename="${m.midiaNome.replace(/"/g, '')}"`);
    return reply.send(Buffer.from(m.midiaDados));
  });
}
