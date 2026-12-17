// ============================================================================
// Rotas PÚBLICAS de rastreio/descadastro de e-mail (sem autenticação):
//  GET /email/px            — pixel 1x1 de abertura (marca abriuEm/aberturas)
//  GET /email/clk           — clique no CTA (marca clicouEm/cliques) e redireciona
//  GET /email/descadastrar  — opt-out de marketing (assinado por HMAC)
// Nada aqui exige admin; são acessadas pelo cliente de e-mail / navegador.
// ============================================================================
import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';
import { verificarEmail } from '../dominio/emailToken.js';

// GIF transparente de 1x1 (o menor pixel de rastreio possível).
const PIXEL = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

const DESTINO_PADRAO = 'https://carteiracac.com/download';

/** Página HTML simples da marca para o fluxo de descadastro. */
function paginaDescadastro(titulo: string, mensagem: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo} — Carteira CAC</title></head>
<body style="margin:0;background:#101310;color:#E7EAE1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:440px;margin:0 auto;padding:64px 24px;text-align:center;">
    <div style="font-size:13px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#93AD65;">Carteira CAC</div>
    <div style="height:2px;width:40px;background:#C9A227;margin:14px auto 28px;border-radius:2px;"></div>
    <h1 style="font-size:22px;margin:0 0 12px;">${titulo}</h1>
    <p style="font-size:15px;line-height:1.6;color:#A9B09E;margin:0;">${mensagem}</p>
  </div>
</body></html>`;
}

export async function rotasPublicoEmail(app: FastifyInstance) {
  // ------------------------------------------------- pixel de abertura
  app.get('/email/px', async (req, reply) => {
    const d = (req.query as { d?: string }).d;
    if (d) {
      // Best-effort: conta a abertura e marca a 1ª (se ainda não houver).
      try {
        await prisma.emailDestinatario.updateMany({
          where: { id: d },
          data: { aberturas: { increment: 1 } },
        });
        await prisma.emailDestinatario.updateMany({
          where: { id: d, abriuEm: null },
          data: { abriuEm: new Date() },
        });
      } catch {
        /* ignora — o pixel sempre responde a imagem */
      }
    }
    reply
      .type('image/gif')
      .header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
      .header('Pragma', 'no-cache');
    return PIXEL;
  });

  // ------------------------------------------------- clique no CTA
  app.get('/email/clk', async (req, reply) => {
    const d = (req.query as { d?: string }).d;
    let destino = DESTINO_PADRAO;
    if (d) {
      try {
        const dest = await prisma.emailDestinatario.findUnique({
          where: { id: d },
          include: { campanha: { select: { ctaUrl: true } } },
        });
        const url = dest?.campanha.ctaUrl;
        // Aceita http(s) e o esquema do app (cacbrasil://), para abrir uma tela
        // específica no celular. Qualquer outra coisa cai no destino padrão.
        if (url && /^(https?|cacbrasil):\/\//i.test(url)) destino = url;
        await prisma.emailDestinatario.updateMany({
          where: { id: d },
          data: { cliques: { increment: 1 } },
        });
        await prisma.emailDestinatario.updateMany({
          where: { id: d, clicouEm: null },
          data: { clicouEm: new Date() },
        });
      } catch {
        /* ignora — sempre redireciona */
      }
    }
    return reply.redirect(destino);
  });

  // ------------------------------------------------- descadastro (opt-out)
  app.get('/email/descadastrar', async (req, reply) => {
    const { u, s } = req.query as { u?: string; s?: string };
    reply.type('text/html; charset=utf-8');
    if (!u || !s || !verificarEmail(u, s)) {
      reply.code(400);
      return paginaDescadastro(
        'Link inválido',
        'Este link de descadastro não é válido ou expirou. Se preferir, responda ao e-mail pedindo a remoção.'
      );
    }
    try {
      await prisma.usuarioApp.updateMany({
        where: { id: u, emailMarketingOptOutEm: null },
        data: { emailMarketingOptOutEm: new Date() },
      });
    } catch {
      /* ignora — mostramos sucesso de qualquer forma */
    }
    return paginaDescadastro(
      'Tudo certo',
      'Você não vai mais receber e-mails de novidades e dicas da Carteira CAC. Avisos essenciais da sua conta (segurança, confirmação) continuam normalmente.'
    );
  });
}
