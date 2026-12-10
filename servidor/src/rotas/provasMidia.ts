import type { FastifyInstance, FastifyRequest } from 'fastify';
import { prisma } from '../db/cliente.js';
import { verificarToken } from '../auth/token.js';
import { lerFaixa, tamanhoDoArquivo } from '../integracoes/videoProvas.js';

/** Token admin do header Authorization OU da query `?token=`. */
function tokenDaRequisicao(req: FastifyRequest): string {
  const cab = req.headers.authorization;
  if (cab?.startsWith('Bearer ')) return cab.slice(7).trim();
  return (req.query as { token?: string }).token ?? '';
}

/**
 * Entrega o vídeo de auditoria guardado no servidor (plano B, sem YouTube) para
 * o player do backoffice. Autenticado por `?token=<jwt admin>` na query — assim
 * a tag `<video src=…>` consegue carregar (ela não manda header Authorization).
 * Suporta Range (HTTP 206) para o navegador buscar/seek no vídeo. Fica FORA do
 * `exigirAdmin()` global por causa do token na query.
 */
export async function rotasProvasMidia(app: FastifyInstance) {
  app.get('/api/admin/execucoes/:id/video', async (req, reply) => {
    try {
      verificarToken(tokenDaRequisicao(req), 'ADMIN');
    } catch {
      return reply.code(401).send({ erro: 'Token inválido ou ausente' });
    }

    const { id } = req.params as { id: string };
    const exec = await prisma.execucaoProva.findUnique({
      where: { id },
      select: { videoArquivo: true, videoMime: true },
    });
    if (!exec?.videoArquivo) return reply.code(404).send({ erro: 'Vídeo não encontrado' });

    const total = await tamanhoDoArquivo(exec.videoArquivo);
    if (total == null) return reply.code(404).send({ erro: 'Vídeo indisponível' });

    const mime = exec.videoMime ?? 'video/mp4';
    const range = req.headers.range;
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Type', mime);
    reply.header('Cache-Control', 'private, max-age=3600');

    // Sem Range: devolve o arquivo inteiro.
    if (!range) {
      reply.header('Content-Length', String(total));
      return reply.send(lerFaixa(exec.videoArquivo, 0, total - 1));
    }

    // Com Range: "bytes=inicio-fim".
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let inicio = m && m[1] ? parseInt(m[1], 10) : 0;
    let fim = m && m[2] ? parseInt(m[2], 10) : total - 1;
    if (Number.isNaN(inicio) || inicio < 0) inicio = 0;
    if (Number.isNaN(fim) || fim >= total) fim = total - 1;
    if (inicio > fim) {
      reply.header('Content-Range', `bytes */${total}`);
      return reply.code(416).send();
    }
    reply.code(206);
    reply.header('Content-Range', `bytes ${inicio}-${fim}/${total}`);
    reply.header('Content-Length', String(fim - inicio + 1));
    return reply.send(lerFaixa(exec.videoArquivo, inicio, fim));
  });
}
