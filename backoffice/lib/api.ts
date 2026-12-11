const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333';
const CHAVE_TOKEN = 'cac.admin.token';
const CHAVE_TIPO = 'cac.sessao.tipo';

export type TipoSessao = 'ADMIN' | 'ENTIDADE';

/** Guarda o token e marca de que público é a sessão (admin do app ou entidade). */
export function salvarToken(token: string, tipo: TipoSessao = 'ADMIN') {
  localStorage.setItem(CHAVE_TOKEN, token);
  localStorage.setItem(CHAVE_TIPO, tipo);
}
export function lerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(CHAVE_TOKEN);
}
export function lerTipo(): TipoSessao | null {
  if (typeof window === 'undefined') return null;
  return (localStorage.getItem(CHAVE_TIPO) as TipoSessao | null) ?? null;
}
export function limparToken() {
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_TIPO);
}

/** URL absoluta de um caminho da API (para <img>/<audio> etc.). */
export function urlApi(caminho: string): string {
  return `${BASE}${caminho}`;
}

/** URL de WebSocket (ws/wss) para um caminho da API, já com o token na query. */
export function urlWs(caminho: string): string {
  const base = BASE.startsWith('http')
    ? BASE
    : `${typeof window !== 'undefined' ? window.location.origin : ''}${BASE}`;
  const u = new URL(`${base}${caminho}`);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  const t = lerToken();
  if (t) u.searchParams.set('token', t);
  return u.toString();
}

/**
 * Baixa um arquivo de uma rota autenticada (Bearer) e abre numa nova aba via
 * blob URL — para endpoints que devolvem bytes crus e não aceitam `?token=`
 * (ex.: a cópia do CRAF da inscrição). Lança em caso de falha.
 */
export async function abrirArquivoApi(caminho: string): Promise<void> {
  const headers: Record<string, string> = {};
  const t = lerToken();
  if (t) headers['Authorization'] = `Bearer ${t}`;
  const resp = await fetch(`${BASE}${caminho}`, { headers });
  if (!resp.ok) {
    const dados = await resp.json().catch(() => ({}));
    throw new ErroApi(resp.status, dados?.erro ?? 'Arquivo indisponível');
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Baixa um arquivo de uma rota (com Bearer) e força o download com um nome.
 * Funciona mesmo cross-origin (API ≠ backoffice), pois busca como blob.
 */
export async function baixarArquivoApi(caminho: string, nomeArquivo: string): Promise<void> {
  const headers: Record<string, string> = {};
  const t = lerToken();
  if (t) headers['Authorization'] = `Bearer ${t}`;
  const resp = await fetch(`${BASE}${caminho}`, { headers });
  if (!resp.ok) {
    const dados = await resp.json().catch(() => ({}));
    throw new ErroApi(resp.status, dados?.erro ?? 'Arquivo indisponível');
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export class ErroApi extends Error {
  constructor(
    public status: number,
    message: string,
    public detalhes?: { campo: string; mensagem: string }[]
  ) {
    super(message);
  }
}

interface Opcoes {
  metodo?: string;
  corpo?: unknown;
  autenticar?: boolean;
}

export async function api<T = unknown>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = 'GET', corpo, autenticar = true } = opcoes;
  const headers: Record<string, string> = {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  if (autenticar) {
    const t = lerToken();
    if (t) headers['Authorization'] = `Bearer ${t}`;
  }

  const resp = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers,
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });

  if (resp.status === 204) return null as T;

  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ErroApi(resp.status, dados?.erro ?? 'Erro na requisição', dados?.detalhes);
  }
  return dados as T;
}
