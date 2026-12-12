import { Redirect } from 'expo-router';

/**
 * Rota não-casada (deeplink vazio, link antigo ou caminho desconhecido). Em vez
 * da tela padrão "Unmatched Route" do expo-router — que parece um bug para o
 * usuário —, manda direto para o Painel. A captura do código de indicação
 * (?ref=) acontece no listener global de `Linking` no _layout, então o redirect
 * aqui não perde a indicação.
 */
export default function NaoEncontrado() {
  return <Redirect href="/" />;
}
