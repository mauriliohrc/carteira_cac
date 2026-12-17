// Assinatura HMAC curta para o link público de descadastro de e-mail. Garante
// que `/email/descadastrar?u=<usuarioId>&s=<assinatura>` só descadastre quem
// recebeu um link legítimo — sem isso, bastaria enumerar ids para descadastrar
// qualquer um. O rastreio de abertura/clique NÃO usa assinatura: usa o id (cuid)
// do destinatário, que já é imprevisível, e o clique redireciona para a URL
// guardada na campanha (sem open-redirect).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ambiente } from '../config/ambiente.js';

/** Assinatura hex (truncada) de um valor, atrelada à chave mestra do ambiente. */
export function assinarEmail(valor: string): string {
  return createHmac('sha256', ambiente.cripto.chave)
    .update(`email:${valor}`)
    .digest('hex')
    .slice(0, 32);
}

/** Verifica a assinatura em tempo constante. */
export function verificarEmail(valor: string, assinatura: string): boolean {
  const esperada = assinarEmail(valor);
  if (assinatura.length !== esperada.length) return false;
  try {
    return timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperada));
  } catch {
    return false;
  }
}
