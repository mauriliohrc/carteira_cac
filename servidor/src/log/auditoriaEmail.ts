import { prisma } from '../db/cliente.js';

export type TipoEmail = 'VERIFICACAO' | 'RESET';
export type StatusEmail = 'OK' | 'FALHOU' | 'PULADO';

/**
 * Registra uma linha no log de envios de e-mail (código de confirmação e reset
 * de senha). Best-effort: nunca lança — um problema ao gravar o log jamais pode
 * derrubar o envio em si. Guarda o código em texto claro de propósito, para o
 * suporte conseguir informar o usuário quando o e-mail não chega.
 */
export async function registrarLogEmail(e: {
  usuarioId?: string | null;
  tipo: TipoEmail;
  destino: string;
  assunto?: string | null;
  codigo?: string | null;
  expiraEm?: Date | null;
  status: StatusEmail;
  erro?: string | null;
}): Promise<void> {
  try {
    await prisma.logEmail.create({
      data: {
        usuarioId: e.usuarioId ?? null,
        tipo: e.tipo,
        destino: e.destino,
        assunto: e.assunto ?? null,
        codigo: e.codigo ?? null,
        expiraEm: e.expiraEm ?? null,
        status: e.status,
        erro: e.erro ?? null,
      },
    });
  } catch {
    /* log é auditoria best-effort */
  }
}
