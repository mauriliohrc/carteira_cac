import { Linking } from 'react-native';
import { router } from 'expo-router';

import { consultarPremiumCache } from '@/billing';
import { abrirAvaliacaoNaLoja } from '@/avaliacao';
import { hrefDeDados, querAvaliar, urlExternaDeDados, type DadosNotificacao } from './rotas';

/**
 * Executa um destino de `DadosNotificacao` — o ponto único usado pelo toque de
 * uma push (`app/_layout.tsx`) E por links internos dentro das notícias
 * (`CorpoHtml`). Trata os casos especiais que não são rota interna (avaliação na
 * loja, link externo, paywall) e cai no router para o resto.
 *
 * `fallbackInicio`: quando nada resolve, abre o Painel (comportamento da push).
 * Para links de notícia fica falso — um link inválido não navega.
 */
export function abrirDestino(
  dados: DadosNotificacao | null | undefined,
  opts: { fallbackInicio?: boolean } = {}
): void {
  // Avaliar o app: abre a loja certa por plataforma.
  if (querAvaliar(dados)) {
    void abrirAvaliacaoNaLoja();
    return;
  }
  // Link externo (ex.: página de download): abre no navegador.
  const urlExterna = urlExternaDeDados(dados);
  if (urlExterna) {
    void Linking.openURL(urlExterna).catch(() => {});
    return;
  }
  // Paywall só para quem ainda não assinou; Premium cai no acervo.
  if (dados?.tela === '/premium') {
    void consultarPremiumCache().then((ehPremium) =>
      router.push((ehPremium ? '/(tabs)/acervo' : '/premium') as never)
    );
    return;
  }
  const destino = hrefDeDados(dados);
  if (destino) router.push(destino as never);
  else if (opts.fallbackInicio) router.push('/(tabs)/index' as never);
}
