import type { FastifyInstance } from 'fastify';
import {
  lerTexto,
  CHAVE_APP_VERSAO_IOS,
  CHAVE_APP_VERSAO_ANDROID,
  CHAVE_APP_DOWNLOAD_URL,
} from '../../config/configStore.js';

/** URL padrão de download quando o admin não configurou uma. */
const URL_DOWNLOAD_PADRAO = 'https://www.carteiracac.com/download';

/**
 * Versão do app disponível na loja (por plataforma) + URL de download. PÚBLICO:
 * o app consulta no boot, mesmo sem login, e compara com a sua própria versão
 * para exibir (ou não) o banner "app desatualizado". Editável no backoffice sem
 * precisar atualizar o app.
 */
export async function rotasVersaoAppV1(app: FastifyInstance) {
  app.get('/app/versao', async () => {
    const [ios, android, url] = await Promise.all([
      lerTexto(CHAVE_APP_VERSAO_IOS),
      lerTexto(CHAVE_APP_VERSAO_ANDROID),
      lerTexto(CHAVE_APP_DOWNLOAD_URL),
    ]);
    return {
      ios: ios || null,
      android: android || null,
      urlDownload: url || URL_DOWNLOAD_PADRAO,
    };
  });
}
