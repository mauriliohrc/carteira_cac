/**
 * Para onde uma notificação / aviso leva ao ser tocado.
 *
 * Puro de propósito (sem importar expo-router): o planejador anexa estes dados
 * à notificação, a caixa os persiste, e tanto o handler de tap quanto a lista
 * de avisos resolvem o destino com `hrefDeDados`. Retrocompat: dados ausentes
 * ou desconhecidos → `null` (o chamador decide o fallback; avisos antigos, que
 * nunca gravaram rota, simplesmente não navegam).
 */

export interface DadosNotificacao {
  /** Classe da notificação — ajuda no roteamento e em métricas. */
  tipo?: 'vencimento' | 'habitualidade' | 'noticia' | 'competicao' | 'reengajamento';
  /** Variante do reengajamento do 2º dia ('documentacao' | 'presente'). */
  variante?: string;
  documentoId?: string;
  armaId?: string;
  noticiaId?: string;
  competicaoId?: string;
  /**
   * Código do serviço de despachante a contratar direto do aviso (ex.:
   * 'RENOVACAO_CRAF' num vencimento de CRAF). Quando presente, o toque abre a
   * tela de pedido já com o serviço (e a arma, via `armaId`) pré-selecionados —
   * o loop "vencimento → renovação em 1 toque".
   */
  servicoDespachante?: string;
  /**
   * Abrir direto o cadastro "arquivo primeiro" (escolher PDF / tirar foto e só
   * então o formulário já preenchido), em vez do formulário em branco. Leva à
   * aba que hospeda esse fluxo, que o dispara ao abrir.
   */
  cadastrar?: 'documento' | 'arma';
  /** Rota literal (fallback de telas sem id, ex.: a caixa de avisos). */
  tela?: string;
  /**
   * Link EXTERNO a abrir no navegador (ex.: página de download). Tratado fora do
   * `hrefDeDados` (que só alimenta o router interno) — ver `urlExternaDeDados`.
   * Versões antigas ignoram este campo e caem no fallback (abrem a caixa de
   * avisos), sem quebrar: o deep link simplesmente não acontece.
   */
  urlExterna?: string;
  /**
   * '1' = abrir a avaliação na loja certa (App Store / Play), escolhida no
   * aparelho pela plataforma. Tratado fora do `hrefDeDados`. Versões antigas
   * ignoram e caem no fallback, sem quebrar.
   */
  avaliar?: string;
}

/** Destino para `router.push`, ou null quando não há rota (sem ação). */
export type DestinoRota =
  | string
  | { pathname: string; params?: Record<string, string> };

export function hrefDeDados(dados: DadosNotificacao | null | undefined): DestinoRota | null {
  if (!dados) return null;
  // Vencimento com serviço: abre o pedido já com o serviço (e a arma) prontos.
  if (dados.servicoDespachante) {
    const params: Record<string, string> = { tipo: String(dados.servicoDespachante) };
    if (dados.armaId) params.armaId = String(dados.armaId);
    return { pathname: '/despachante/pedido', params };
  }
  if (dados.noticiaId) return { pathname: '/noticias/[id]', params: { id: String(dados.noticiaId) } };
  if (dados.competicaoId)
    return { pathname: '/competicoes/[id]', params: { id: String(dados.competicaoId) } };
  if (dados.documentoId)
    return { pathname: '/documento/[id]', params: { id: String(dados.documentoId) } };
  if (dados.armaId) return { pathname: '/arma/[id]', params: { id: String(dados.armaId) } };
  // Cadastro "arquivo primeiro": a aba dispara o seletor (PDF/foto) ao abrir.
  if (dados.cadastrar === 'documento')
    return { pathname: '/(tabs)/pessoais', params: { novo: '1' } };
  if (dados.cadastrar === 'arma') return { pathname: '/(tabs)/acervo', params: { novo: '1' } };
  if (dados.tipo === 'habitualidade')
    return { pathname: '/(tabs)/acervo', params: { aba: 'habitualidade' } };
  if (dados.tela) return dados.tela;
  return null;
}

/**
 * URL externa a abrir no navegador, se os dados pedirem uma — e só quando for
 * http(s) (não abrimos esquemas arbitrários vindos de uma push). Null caso
 * contrário. O chamador usa `Linking.openURL`.
 */
export function urlExternaDeDados(dados: DadosNotificacao | null | undefined): string | null {
  const url = dados?.urlExterna;
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) return url;
  return null;
}

/** Os dados pedem para abrir a avaliação na loja? */
export function querAvaliar(dados: DadosNotificacao | null | undefined): boolean {
  return dados?.avaliar === '1';
}

/**
 * Alvos nomeados de deep-link, usados tanto pela push quanto por links dentro
 * das notícias. A notícia usa a URL `https://carteiracac.com/ir/<alvo>` (que o
 * app intercepta e roteia); cada `<alvo>` mapeia para estes `DadosNotificacao`.
 */
export const ALVOS_DEEPLINK: Record<string, DadosNotificacao> = {
  acervo: { tela: '/(tabs)/acervo' },
  habitualidade: { tipo: 'habitualidade' },
  caca: { tela: '/(tabs)/caca' },
  servicos: { tela: '/(tabs)/despachante' },
  documentos: { tela: '/(tabs)/pessoais' },
  filiacao: { tela: '/filiacao' },
  ajustes: { tela: '/mais' },
  indicacao: { tela: '/indicacao' },
  'cadastrar-arma': { cadastrar: 'arma' },
  'cadastrar-documento': { cadastrar: 'documento' },
  avaliar: { avaliar: '1' },
  premium: { tela: '/premium' },
  download: { urlExterna: 'https://www.carteiracac.com/download' },
};

/**
 * Interpreta um link de notícia (`https://carteiracac.com/ir/<alvo>`) como um
 * destino interno do app. Null quando não é um link de deep-link (segue como
 * link externo normal). Aceita com ou sem `www`, com `/` final opcional.
 */
export function dadosDeLinkNoticia(url: string): DadosNotificacao | null {
  const m = /^https?:\/\/(?:www\.)?carteiracac\.com\/ir\/([a-z-]+)\/?$/i.exec(url.trim());
  if (!m) return null;
  return ALVOS_DEEPLINK[m[1].toLowerCase()] ?? null;
}

/** Lê a rota gravada num aviso (JSON) com tolerância a lixo. */
export function dadosDeJSON(bruto: string | null | undefined): DadosNotificacao | null {
  if (!bruto) return null;
  try {
    const o = JSON.parse(bruto);
    return o && typeof o === 'object' ? (o as DadosNotificacao) : null;
  } catch {
    return null;
  }
}
