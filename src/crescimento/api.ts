import { apiApp } from '@/conta/api';
import { lerToken } from '@/conta/armazenamento';

/** Cliente do app para crescimento: indicação (referral) e presente (desconto). */

export interface ResumoIndicacao {
  codigo: string;
  convidados: number;
  creditados: number;
  mesesPorIndicacao: number;
}

export interface PresenteDesconto {
  percentual: number;
  origem?: string;
  expiraEm: string | null;
}

/** Código de indicação do usuário + quantos convidou/creditou. */
export async function obterIndicacao(): Promise<ResumoIndicacao | null> {
  const token = await lerToken();
  if (!token) return null;
  try {
    return await apiApp<ResumoIndicacao>('/indicacao', { token });
  } catch {
    return null;
  }
}

/** Resgata o presente (10% no despachante). Idempotente no servidor. */
export async function resgatarPresente(): Promise<PresenteDesconto | null> {
  const token = await lerToken();
  if (!token) return null;
  try {
    const r = await apiApp<{ ok: boolean; desconto: PresenteDesconto }>('/presente/resgatar', {
      metodo: 'POST',
      token,
    });
    return r?.desconto ?? null;
  } catch {
    return null;
  }
}

/** Desconto disponível no momento (ou null). */
export async function obterPresente(): Promise<PresenteDesconto | null> {
  const token = await lerToken();
  if (!token) return null;
  try {
    const r = await apiApp<{ desconto: PresenteDesconto | null }>('/presente', { token });
    return r?.desconto ?? null;
  } catch {
    return null;
  }
}
