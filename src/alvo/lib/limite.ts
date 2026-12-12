// Limite diário + telemetria da Análise de Alvo — tudo no SERVIDOR (à prova de
// burla). Premium = ilimitado; grátis = 1/dia. Falha de rede NÃO trava a UX
// (fail-open); o servidor rechega ao registrar a análise.
import { apiApp } from '@/conta/api';
import { lerToken } from '@/conta/armazenamento';

export const LIMITE_FREE = 1;

export interface LimiteAlvo {
  premium: boolean;
  limite: number;
  usadasHoje: number;
  podeAnalisar: boolean;
}

export async function limiteAlvo(): Promise<LimiteAlvo> {
  try {
    const token = await lerToken();
    return await apiApp<LimiteAlvo>('/alvo/limite', { token });
  } catch {
    return { premium: false, limite: LIMITE_FREE, usadasHoje: 0, podeAnalisar: true };
  }
}

/** Registra uma análise concluída (servidor conta p/ o limite e guarda p/ o
 *  perfil). `dados` = {molde, mao, nDisparos, fundamentos:[{id, zona}]}. */
export async function registrarAnalise(dados: unknown): Promise<{ ok: boolean; bloqueado: boolean }> {
  try {
    const token = await lerToken();
    await apiApp('/alvo/analise', { metodo: 'POST', corpo: { dados }, token });
    return { ok: true, bloqueado: false };
  } catch (e) {
    const status = (e as { status?: number })?.status;
    if (status === 403) return { ok: false, bloqueado: true };
    return { ok: true, bloqueado: false };
  }
}

/** Telemetria leve de uso (best-effort). */
export async function eventoAlvo(tipo: 'ABRIU' | 'FOTO'): Promise<void> {
  try {
    const token = await lerToken();
    await apiApp('/alvo/evento', { metodo: 'POST', corpo: { tipo }, token });
  } catch {
    /* ignora */
  }
}
