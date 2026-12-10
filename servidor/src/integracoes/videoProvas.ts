/**
 * Plano B do vídeo de auditoria das Provas da Liga: enquanto o YouTube não está
 * configurado, o app envia o vídeo para o SERVIDOR, que o guarda em disco em
 * `dados/provas-videos/pendentes/` até a moderação. Depois que o moderador
 * aceita/rejeita, o vídeo é RE-ENCODADO menor (ffmpeg) e movido para
 * `dados/provas-videos/arquivados/`, liberando espaço sem perder o registro.
 *
 * O diretório `dados/` é excluído do rsync de deploy e do git — os vídeos
 * sobrevivem entre deploys e nunca são versionados.
 */
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const RAIZ = path.join(process.cwd(), 'dados', 'provas-videos');
const FFMPEG = process.env.FFMPEG_PATH ?? 'ffmpeg';

/** Teto de segurança do upload (alinhado ao limite do nginx = 500 MB). */
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

function extDoMime(mime?: string | null): string {
  const m = (mime ?? '').toLowerCase();
  if (m.includes('quicktime') || m.includes('mov')) return 'mov';
  if (m.includes('webm')) return 'webm';
  return 'mp4';
}

/** Caminho absoluto no disco a partir do caminho relativo guardado no banco. */
export function caminhoAbsoluto(relativo: string): string {
  return path.join(RAIZ, relativo);
}

/** Conta os bytes que passam e aborta se estourar o teto. */
function limitador(max: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _enc, cb) {
      total += chunk.length;
      if (total > max) {
        cb(new Error('video_muito_grande'));
        return;
      }
      cb(null, chunk);
    },
  });
}

/**
 * Grava o stream do vídeo em `pendentes/<execId>.<ext>`. Devolve o caminho
 * relativo (para guardar no banco) e o tamanho. Em erro, remove o arquivo
 * parcial e relança.
 */
export async function salvarVideoPendente(
  execId: string,
  origem: Readable,
  mime?: string | null
): Promise<{ arquivo: string; tamanho: number }> {
  const dir = path.join(RAIZ, 'pendentes');
  await mkdir(dir, { recursive: true });
  const relativo = path.posix.join('pendentes', `${execId}.${extDoMime(mime)}`);
  const destino = path.join(RAIZ, relativo);
  try {
    await pipeline(origem, limitador(MAX_VIDEO_BYTES), createWriteStream(destino));
  } catch (e) {
    await rm(destino, { force: true }).catch(() => {});
    throw e;
  }
  const s = await stat(destino);
  return { arquivo: relativo, tamanho: s.size };
}

/** Remove um vídeo do disco (best-effort). */
export async function removerVideo(relativo: string | null | undefined): Promise<void> {
  if (!relativo) return;
  await rm(path.join(RAIZ, relativo), { force: true }).catch(() => {});
}

/** Abre um stream de leitura de uma faixa (Range) do arquivo. */
export function lerFaixa(relativo: string, inicio: number, fim: number) {
  return createReadStream(path.join(RAIZ, relativo), { start: inicio, end: fim });
}

/** Tamanho do arquivo em disco (null se não existir). */
export async function tamanhoDoArquivo(relativo: string): Promise<number | null> {
  try {
    const s = await stat(path.join(RAIZ, relativo));
    return s.size;
  } catch {
    return null;
  }
}

/**
 * Re-encoda o vídeo pendente para um MP4 menor (480p, H.264 CRF 30, áudio AAC
 * 64k, faststart) em `arquivados/<execId>.mp4`, apaga o original e devolve o
 * novo caminho + tamanho. Devolve null se o ffmpeg falhar (mantém o original).
 */
export async function compactarVideo(
  execId: string,
  relOrigem: string
): Promise<{ arquivo: string; tamanho: number } | null> {
  const dir = path.join(RAIZ, 'arquivados');
  await mkdir(dir, { recursive: true });
  const origem = path.join(RAIZ, relOrigem);
  const relDestino = path.posix.join('arquivados', `${execId}.mp4`);
  const destino = path.join(RAIZ, relDestino);

  const args = [
    '-y',
    '-i', origem,
    '-vf', 'scale=-2:480',
    '-c:v', 'libx264',
    '-preset', 'veryslow',
    '-crf', '30',
    '-c:a', 'aac',
    '-b:a', '64k',
    '-movflags', '+faststart',
    destino,
  ];

  const ok = await new Promise<boolean>((resolve) => {
    const proc = spawn(FFMPEG, args, { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
  if (!ok) {
    await rm(destino, { force: true }).catch(() => {});
    return null;
  }

  const s = await stat(destino).catch(() => null);
  if (!s) return null;
  // Original cumpriu seu papel (moderação): remove para liberar espaço.
  if (path.resolve(origem) !== path.resolve(destino)) {
    await rm(origem, { force: true }).catch(() => {});
  }
  return { arquivo: relDestino, tamanho: s.size };
}
