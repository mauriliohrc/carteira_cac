import { prisma } from '../db/cliente.js';

export type CanalLog = 'WHATSAPP' | 'PUSH' | 'EMAIL';
export type TipoLog =
  | 'BOAS_VINDAS'
  | 'PREMIUM_1D'
  | 'SEM_ARMA_7D'
  | 'INATIVO_30D'
  | 'WINBACK'
  | 'NOTICIA'
  | 'DESPACHANTE'
  | 'CAMPANHA';
export type StatusLog = 'OK' | 'FALHOU' | 'PULADO';

/**
 * Registra uma linha no log de auditoria de envios (WhatsApp/push automáticos e
 * notícias). Best-effort: nunca lança — um problema ao gravar o log jamais pode
 * derrubar o envio em si.
 */
export async function registrarLog(e: {
  usuarioId?: string | null;
  canal: CanalLog;
  tipo: TipoLog;
  referenciaId?: string | null;
  titulo?: string | null;
  corpo?: string | null;
  destino?: string | null;
  status: StatusLog;
  erro?: string | null;
}): Promise<void> {
  try {
    await prisma.logNotificacao.create({
      data: {
        usuarioId: e.usuarioId ?? null,
        canal: e.canal,
        tipo: e.tipo,
        referenciaId: e.referenciaId ?? null,
        titulo: e.titulo ?? null,
        corpo: e.corpo ?? null,
        destino: e.destino ?? null,
        status: e.status,
        erro: e.erro ?? null,
      },
    });
  } catch {
    /* log é auditoria best-effort */
  }
}
