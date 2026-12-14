import type { NextRequest } from 'next/server';
import sharp from 'sharp';

/**
 * Proxy/normalizador de imagem para Open Graph.
 *
 * As notícias guardam `imagemUrl` de hosts externos arbitrários — muitas vezes
 * em WebP, sem dimensões e de tamanho imprevisível. O WhatsApp NÃO renderiza
 * preview de imagem WebP e o Facebook ignora imagens externas problemáticas.
 *
 * Aqui buscamos a imagem de origem e devolvemos sempre um JPEG 1200x630, que
 * é o formato que WhatsApp/Facebook aceitam para o cartão de compartilhamento.
 * Em qualquer falha, caímos na imagem de marca padrão (PNG).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LARGURA = 1200;
const ALTURA = 630;
const FALLBACK = 'https://www.carteiracac.com/og-image.png';

export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get('u');
  if (!u) return Response.redirect(FALLBACK, 302);

  let alvo: URL;
  try {
    alvo = new URL(u);
  } catch {
    return Response.redirect(FALLBACK, 302);
  }
  if (alvo.protocol !== 'https:' && alvo.protocol !== 'http:') {
    return Response.redirect(FALLBACK, 302);
  }

  try {
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(alvo.toString(), {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CarteiraCAC-OG/1.0)' },
    });
    clearTimeout(prazo);
    if (!resp.ok) return Response.redirect(FALLBACK, 302);

    const entrada = Buffer.from(await resp.arrayBuffer());
    const jpeg = await sharp(entrada)
      .rotate()
      .resize(LARGURA, ALTURA, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 82 })
      .toBuffer();

    return new Response(new Uint8Array(jpeg), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(jpeg.length),
        'Cache-Control': 'public, max-age=86400, s-maxage=604800',
      },
    });
  } catch {
    return Response.redirect(FALLBACK, 302);
  }
}
