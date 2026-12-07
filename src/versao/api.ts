import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { apiApp } from '@/conta/api';

/** Página de download (fallback quando o servidor não respondeu). */
export const URL_DOWNLOAD_PADRAO = 'https://www.carteiracac.com/download';

export interface StatusVersao {
  /** App local é mais antigo que a versão da loja → mostrar o banner. */
  desatualizado: boolean;
  /** Para onde o banner leva (loja/página de download). */
  url: string;
  /** Versão disponível na loja para esta plataforma (ou null). */
  versaoLoja: string | null;
  /** Versão instalada neste aparelho. */
  versaoAtual: string;
}

/** Compara "1.9.4" vs "1.10.0" numericamente por segmento. <0 se a<b. */
export function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * Consulta a versão disponível na loja (configurada no backoffice) e decide se
 * o app está desatualizado. Best-effort: qualquer falha → não desatualizado
 * (nunca bloqueia nem assusta o usuário por causa de rede).
 */
export async function verificarVersao(): Promise<StatusVersao> {
  const versaoAtual = Constants.expoConfig?.version ?? '0.0.0';
  try {
    const r = await apiApp<{ ios: string | null; android: string | null; urlDownload: string }>(
      '/versao'
    );
    const versaoLoja = Platform.OS === 'ios' ? r.ios : r.android;
    const url = r.urlDownload || URL_DOWNLOAD_PADRAO;
    const desatualizado = !!versaoLoja && compararVersao(versaoAtual, versaoLoja) < 0;
    return { desatualizado, url, versaoLoja, versaoAtual };
  } catch {
    return { desatualizado: false, url: URL_DOWNLOAD_PADRAO, versaoLoja: null, versaoAtual };
  }
}
