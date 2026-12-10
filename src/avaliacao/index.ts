/**
 * Pedido de avaliação na loja — o prompt nativo de 5 estrelas
 * ("Está gostando do Carteira CAC?").
 *
 * Quem controla se o diálogo aparece é a Apple/Google (há um limite de vezes
 * por ano); o app apenas SOLICITA no momento certo. Escolhemos o cadastro da
 * primeira arma: é quando o usuário tirou valor real do app. Pedimos uma única
 * vez — guardamos um marcador em `config` para nunca insistir.
 */
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';

import { CHAVES, gravarConfig, lerConfig } from '@/db/config';

/** Páginas de avaliação por loja (IDs reais do app). */
const URL_AVALIACAO_IOS =
  'https://apps.apple.com/br/app/carteira-cac/id6814230068?action=write-review';
const URL_AVALIACAO_ANDROID = 'market://details?id=br.com.cacbrasil.carteira';
const URL_AVALIACAO_ANDROID_WEB =
  'https://play.google.com/store/apps/details?id=br.com.cacbrasil.carteira';

/**
 * Abre a avaliação na loja certa (App Store no iOS, Play no Android) — usado
 * pelo deep-link "Avaliar o aplicativo" de uma push. No Android tenta o app da
 * Play (`market://`) e cai no site se ele não estiver instalado. Best-effort:
 * qualquer falha é engolida (a avaliação é um bônus, nunca atrapalha).
 */
export async function abrirAvaliacaoNaLoja(): Promise<void> {
  try {
    if (Platform.OS === 'ios') {
      await Linking.openURL(URL_AVALIACAO_IOS);
      return;
    }
    const ok = await Linking.canOpenURL(URL_AVALIACAO_ANDROID).catch(() => false);
    await Linking.openURL(ok ? URL_AVALIACAO_ANDROID : URL_AVALIACAO_ANDROID_WEB);
  } catch {
    // sem loja (simulador/web): ignora.
  }
}

export async function pedirAvaliacaoUmaVez(): Promise<void> {
  try {
    if ((await lerConfig(CHAVES.avaliacaoPedida)) === '1') return;

    // Sem ação de avaliação disponível (loja ausente, simulador): não queima o
    // marcador — tenta de novo numa próxima ocasião.
    if (!(await StoreReview.hasAction())) return;

    await gravarConfig(CHAVES.avaliacaoPedida, '1');
    await StoreReview.requestReview();
  } catch {
    // A avaliação é um bônus; qualquer falha aqui nunca deve atrapalhar o app.
  }
}
