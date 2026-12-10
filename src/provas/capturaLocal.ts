import * as FS from 'expo-file-system/legacy';

/**
 * Persistência local das capturas de uma execução de prova (vídeo + foto do
 * alvo). OFFLINE-FIRST: o que o usuário grava fica salvo em disco DURÁVEL
 * (documentDirectory) e só é removido quando ele ENVIA com sucesso ou DESCARTA
 * explicitamente. Assim, crash/reinício do app não perde a passada gravada.
 *
 * Guardamos um JSON por inscrição (`<inscricaoId>.json`) + os arquivos de mídia
 * ao lado, dentro de `provas-capturas/`.
 */
const DIR = `${FS.documentDirectory}provas-capturas/`;

export interface CapturaLocal {
  inscricaoId: string;
  provaId: string;
  /** Caminho durável do vídeo já copiado (file://…). */
  videoUri: string;
  videoMime: string;
  /** Caminho durável da foto do alvo, quando já capturada. */
  alvoUri?: string | null;
  /** Id da execução no servidor, quando o vídeo já foi enviado. */
  execucaoId?: string | null;
  /** true quando o vídeo já subiu com sucesso (falta só o alvo). */
  videoEnviado?: boolean;
  criadoEm: string;
}

async function garantirDir(): Promise<void> {
  const info = await FS.getInfoAsync(DIR);
  if (!info.exists) await FS.makeDirectoryAsync(DIR, { intermediates: true });
}

function metaPath(inscricaoId: string): string {
  return `${DIR}${inscricaoId}.json`;
}

function extDoMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('quicktime') || m.includes('mov')) return 'mov';
  if (m.includes('webm')) return 'webm';
  return 'mp4';
}

async function gravarMeta(cap: CapturaLocal): Promise<void> {
  await garantirDir();
  await FS.writeAsStringAsync(metaPath(cap.inscricaoId), JSON.stringify(cap));
}

/** Lê a captura pendente de uma inscrição (null se não houver). */
export async function obterCaptura(inscricaoId: string): Promise<CapturaLocal | null> {
  try {
    const info = await FS.getInfoAsync(metaPath(inscricaoId));
    if (!info.exists) return null;
    const txt = await FS.readAsStringAsync(metaPath(inscricaoId));
    const cap = JSON.parse(txt) as CapturaLocal;
    // Se o arquivo de vídeo sumiu do disco, a captura não serve mais.
    const v = await FS.getInfoAsync(cap.videoUri);
    if (!v.exists) {
      await descartarCaptura(inscricaoId);
      return null;
    }
    return cap;
  } catch {
    return null;
  }
}

/** Copia o vídeo gravado (uri temporária da câmera) para o armazenamento durável. */
export async function salvarVideoCaptura(
  inscricaoId: string,
  provaId: string,
  tempUri: string,
  mime: string
): Promise<CapturaLocal> {
  await garantirDir();
  const destino = `${DIR}${inscricaoId}-video.${extDoMime(mime)}`;
  await FS.deleteAsync(destino, { idempotent: true });
  await FS.copyAsync({ from: tempUri, to: destino });
  const cap: CapturaLocal = {
    inscricaoId,
    provaId,
    videoUri: destino,
    videoMime: mime,
    alvoUri: null,
    execucaoId: null,
    videoEnviado: false,
    criadoEm: new Date().toISOString(),
  };
  await gravarMeta(cap);
  return cap;
}

/** Marca que o vídeo já foi enviado ao servidor (guarda o id da execução). */
export async function marcarVideoEnviado(
  inscricaoId: string,
  execucaoId: string
): Promise<void> {
  const cap = await obterCaptura(inscricaoId);
  if (!cap) return;
  await gravarMeta({ ...cap, execucaoId, videoEnviado: true });
}

/** Copia a foto do alvo para o armazenamento durável e atualiza a captura.
 *  Devolve o caminho durável (ou null se não havia captura de vídeo). */
export async function salvarAlvoCaptura(
  inscricaoId: string,
  tempUri: string
): Promise<string | null> {
  const cap = await obterCaptura(inscricaoId);
  if (!cap) return null;
  await garantirDir();
  const ext = tempUri.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  const destino = `${DIR}${inscricaoId}-alvo.${ext}`;
  await FS.deleteAsync(destino, { idempotent: true });
  await FS.copyAsync({ from: tempUri, to: destino });
  await gravarMeta({ ...cap, alvoUri: destino });
  return destino;
}

/** Remove a captura (mídia + metadados) — ao enviar tudo ou ao descartar. */
export async function descartarCaptura(inscricaoId: string): Promise<void> {
  try {
    const txt = await FS.readAsStringAsync(metaPath(inscricaoId)).catch(() => '');
    if (txt) {
      const cap = JSON.parse(txt) as CapturaLocal;
      if (cap.videoUri) await FS.deleteAsync(cap.videoUri, { idempotent: true });
      if (cap.alvoUri) await FS.deleteAsync(cap.alvoUri, { idempotent: true });
    }
    await FS.deleteAsync(metaPath(inscricaoId), { idempotent: true });
  } catch {
    /* best-effort */
  }
}
