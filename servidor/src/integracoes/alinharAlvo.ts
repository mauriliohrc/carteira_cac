/**
 * Alinhamento do modelo de alvo sobre a foto do atirador — chama o script
 * Python (OpenCV/ORB) em `analisador-alvo/alinhar.py`, no espírito do ffmpeg:
 * um processo por requisição, imagens em arquivos temporários.
 *
 * Devolve os 4 cantos da referência projetados na foto (coords 0..1) para o
 * backoffice encaixar o modelo. Se o Python/venv não existir, devolve ok:false
 * (a moderação cai no posicionamento manual, sem quebrar).
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// cwd do processo = raiz do `servidor/` (tanto em dev/tsx quanto no PM2/dist).
const RAIZ = join(process.cwd(), 'analisador-alvo');
const PY = process.env.ALINHAR_PY ?? join(RAIZ, '.venv/bin/python');
const SCRIPT = process.env.ALINHAR_SCRIPT ?? join(RAIZ, 'alinhar.py');

export interface ResultadoAlinhamento {
  ok: boolean;
  cantos?: [number, number][];
  inliers?: number;
  erro?: string;
}

function extDoMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  return 'jpg';
}

export async function alinharAlvo(
  fotoBuf: Buffer,
  fotoMime: string,
  refBuf: Buffer,
  refMime: string
): Promise<ResultadoAlinhamento> {
  const dir = await mkdtemp(join(tmpdir(), 'alvo-'));
  const fp = join(dir, `foto.${extDoMime(fotoMime)}`);
  const rp = join(dir, `ref.${extDoMime(refMime)}`);
  try {
    await writeFile(fp, fotoBuf);
    await writeFile(rp, refBuf);
    const saida = await new Promise<string>((res, rej) => {
      const p = spawn(PY, [SCRIPT, fp, rp]);
      let out = '';
      let err = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('error', rej);
      p.on('close', (code) => (out.trim() ? res(out) : rej(new Error(`alinhar ${code}: ${err.slice(-200)}`))));
    });
    const linha = saida.trim().split('\n').pop() || '{}';
    return JSON.parse(linha) as ResultadoAlinhamento;
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message.slice(0, 120) : 'falha' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
