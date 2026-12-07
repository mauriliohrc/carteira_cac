import { EventEmitter } from 'node:events';

/**
 * Barramento em processo para o chat de WhatsApp. O módulo de chat emite
 * 'evento' a cada mensagem/conversa nova; o stream SSE/WebSocket do backoffice
 * assina e repassa aos clientes conectados. Fica isolado para evitar ciclos de
 * import entre o cliente Baileys e as rotas.
 */
export const barramentoChat = new EventEmitter();
// Vários atendentes podem abrir o stream ao mesmo tempo — sem teto de listeners.
barramentoChat.setMaxListeners(0);

export type EventoChat =
  | { tipo: 'mensagem'; conversaId: string; mensagem: unknown }
  | { tipo: 'mensagem-alterada'; conversaId: string; mensagem: unknown }
  | { tipo: 'conversa'; conversa: unknown };

export function emitirEventoChat(evento: EventoChat): void {
  barramentoChat.emit('evento', evento);
}
