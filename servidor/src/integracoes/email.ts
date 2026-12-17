// Envio de e-mails transacionais via SMTP (Hostinger).
//
// Um único transporte é reaproveitado no processo. Se o SMTP não estiver
// configurado (sem MAIL_USER/MAIL_PASS), o envio é um no-op que apenas loga —
// assim o fluxo não quebra em desenvolvimento, e as rotas devolvem o código no
// corpo só fora de produção.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import { ambiente } from '../config/ambiente.js';

let transporte: Transporter | null = null;

function obterTransporte(): Transporter | null {
  if (!ambiente.mail.ativo) return null;
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: ambiente.mail.host,
      port: ambiente.mail.porta,
      secure: ambiente.mail.porta === 465, // 465 = SSL; 587 = STARTTLS
      auth: { user: ambiente.mail.usuario, pass: ambiente.mail.senha },
    });
  }
  return transporte;
}

// Logo embutido via CID (mais confiável que data:/URL remota). Fica em
// servidor/assets/logo-email.png; se faltar, o wordmark carrega a marca.
const CID_LOGO = 'logocac';
const CAMINHO_LOGO = resolve(dirname(fileURLToPath(import.meta.url)), '../../assets/logo-email.png');
const TEM_LOGO = existsSync(CAMINHO_LOGO);

export interface Email {
  para: string;
  assunto: string;
  html: string;
  texto: string;
}

/**
 * Envia o e-mail. Devolve `true` se foi entregue ao SMTP; `false` se o envio
 * está desligado (sem infra) — nesse caso o chamador decide o fallback.
 */
export async function enviarEmail(email: Email): Promise<boolean> {
  const t = obterTransporte();
  if (!t) return false;
  await t.sendMail({
    from: ambiente.mail.remetente,
    to: email.para,
    subject: email.assunto,
    text: email.texto,
    html: email.html,
    attachments: TEM_LOGO
      ? [{ filename: 'carteira-cac.png', path: CAMINHO_LOGO, cid: CID_LOGO }]
      : undefined,
  });
  return true;
}

// --------------------------------------------------------------- templates
// Identidade "manual de campo": verde-oliva e latão sobre grafite.
const COR = {
  grafite: '#101310',
  superficie: '#171B16',
  caixa: '#1F241D',
  borda: '#2A3027',
  oliva: '#93AD65',
  olivaForte: '#AEC585',
  latao: '#C9A227',
  texto: '#E7EAE1',
  textoMedio: '#A9B09E',
  textoFraco: '#79806F',
} as const;

function cabecalhoMarca(): string {
  const logo = TEM_LOGO
    ? `<img src="cid:${CID_LOGO}" width="56" height="56" alt="Carteira CAC"
         style="display:block;margin:0 auto 10px;border-radius:12px" />`
    : '';
  return `${logo}
    <div style="text-align:center;font-size:13px;font-weight:700;letter-spacing:3px;
                text-transform:uppercase;color:${COR.oliva}">Carteira CAC</div>
    <div style="height:2px;width:40px;background:${COR.latao};margin:12px auto 0;border-radius:2px"></div>`;
}

function moldura(titulo: string, corpo: string): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${COR.grafite};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.grafite};">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:460px;background:${COR.superficie};border:1px solid ${COR.borda};
                    border-radius:16px;overflow:hidden;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
        <tr><td style="padding:28px 28px 20px;border-bottom:1px solid ${COR.borda};">
          ${cabecalhoMarca()}
        </td></tr>
        <tr><td style="padding:26px 28px 30px;">
          <h1 style="margin:0 0 10px;font-size:19px;line-height:1.3;color:${COR.texto};">${titulo}</h1>
          ${corpo}
          <p style="font-size:12px;color:${COR.textoFraco};margin:26px 0 0;line-height:1.5;">
            Se você não solicitou isto, ignore este e-mail com segurança. Nunca compartilhe este
            código — a equipe da Carteira CAC jamais vai pedi-lo.
          </p>
        </td></tr>
        <tr><td style="padding:16px 28px;background:${COR.grafite};border-top:1px solid ${COR.borda};">
          <div style="font-size:11px;color:${COR.textoFraco};text-align:center;">
            Carteira CAC · seu acervo de CAC organizado e sempre à mão
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function blocoCodigo(codigo: string): string {
  return `<div style="font-size:34px;font-weight:800;letter-spacing:10px;color:${COR.olivaForte};
              background:${COR.caixa};border:1px solid ${COR.borda};border-radius:12px;
              padding:18px 0;text-align:center;margin:18px 0 6px;">${codigo}</div>`;
}

/** E-mail com o código de 6 dígitos para confirmar a conta. */
export function emailCodigoVerificacao(codigo: string): Omit<Email, 'para'> {
  const html = moldura(
    'Confirme seu e-mail',
    `<p style="font-size:14px;color:${COR.textoMedio};line-height:1.6;margin:0;">
       Use o código abaixo no app para confirmar sua conta e liberar a importação do seu acervo.
       Ele expira em <strong style="color:${COR.texto};">24 horas</strong>.</p>
     ${blocoCodigo(codigo)}`
  );
  return {
    assunto: `${codigo} é o seu código de confirmação — Carteira CAC`,
    html,
    texto: `Carteira CAC\n\nSeu código de confirmação é ${codigo}. Ele expira em 24 horas.\n\nSe você não solicitou, ignore este e-mail.`,
  };
}

/** E-mail com o código para redefinir a senha. */
export function emailResetSenha(codigo: string): Omit<Email, 'para'> {
  const html = moldura(
    'Redefinir sua senha',
    `<p style="font-size:14px;color:${COR.textoMedio};line-height:1.6;margin:0;">
       Use o código abaixo no app para criar uma nova senha. Ele expira em
       <strong style="color:${COR.texto};">1 hora</strong>.</p>
     ${blocoCodigo(codigo)}`
  );
  return {
    assunto: `${codigo} é o seu código para redefinir a senha — Carteira CAC`,
    html,
    texto: `Carteira CAC\n\nSeu código para redefinir a senha é ${codigo}. Ele expira em 1 hora.\n\nSe você não solicitou, ignore este e-mail.`,
  };
}

// ------------------------------------------------------- e-mail de MARKETING
// Campanha de conversão: imagem (hero) + título + corpo + botão CTA + rodapé
// com descadastro, e pixel de abertura. Links de CTA e pixel apontam para rotas
// públicas de rastreamento (ver dominio/emailCampanha.ts e rotas/publicoEmail.ts).

/** Escapa HTML e preserva quebras de linha (\n\n → parágrafo, \n → <br>). */
function corpoParaHtml(corpo: string): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  return corpo
    .split(/\n{2,}/)
    .map(
      (par) =>
        `<p style="font-size:15px;color:${COR.textoMedio};line-height:1.65;margin:0 0 16px;">${esc(
          par
        ).replace(/\n/g, '<br>')}</p>`
    )
    .join('');
}

export interface ConteudoMarketing {
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl?: string | null;
  ctaTexto?: string | null;
  /** URL já rastreável (rota /email/clk) para onde o botão leva. */
  ctaUrl?: string | null;
  /** URL do pixel 1x1 de abertura (rota /email/px). */
  pixelUrl?: string | null;
  /** URL de descadastro (rota /email/descadastrar). */
  unsubUrl?: string | null;
}

/** Texto de pré-visualização (preheader) a partir do corpo — some na caixa. */
function preheader(corpo: string): string {
  const limpo = corpo.replace(/\s+/g, ' ').trim().slice(0, 110);
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;">${limpo}</div>`;
}

/** Monta o e-mail de marketing completo ({assunto, html, texto}). */
export function montarEmailMarketing(c: ConteudoMarketing): Omit<Email, 'para'> {
  const hero = c.imagemUrl
    ? `<tr><td style="padding:0;">
         <img src="${c.imagemUrl}" alt="" width="520"
              style="display:block;width:100%;max-width:520px;height:auto;border:0;" />
       </td></tr>`
    : '';
  const botao =
    c.ctaTexto && c.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:22px auto 6px;">
           <tr><td align="center" style="border-radius:999px;background:${COR.oliva};box-shadow:0 6px 16px rgba(147,173,101,.28);">
             <a href="${c.ctaUrl}" target="_blank"
                style="display:inline-block;padding:15px 34px;font-size:15px;font-weight:700;letter-spacing:.2px;
                       color:${COR.grafite};text-decoration:none;border-radius:999px;">
               ${c.ctaTexto} &nbsp;&rarr;
             </a>
           </td></tr>
         </table>`
      : '';
  const rodapeDescadastro = c.unsubUrl
    ? `<div style="font-size:11px;color:${COR.textoFraco};text-align:center;margin-top:8px;line-height:1.6;">
         Você recebe este e-mail por ter uma conta na Carteira CAC.<br>
         <a href="${c.unsubUrl}" target="_blank" style="color:${COR.textoMedio};text-decoration:underline;">Descadastrar</a>
       </div>`
    : '';
  const pixel = c.pixelUrl
    ? `<img src="${c.pixelUrl}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;opacity:0;overflow:hidden;" />`
    : '';

  const html = `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark light">
  <style>
    @media only screen and (max-width:600px){
      .cac-card{width:100% !important;border-radius:0 !important;border-left:0 !important;border-right:0 !important;}
      .cac-pad{padding-left:22px !important;padding-right:22px !important;}
      .cac-titulo{font-size:22px !important;}
    }
    a{color:${COR.olivaForte};}
  </style>
</head>
<body style="margin:0;padding:0;background:${COR.grafite};-webkit-text-size-adjust:100%;">
  ${preheader(c.corpo)}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.grafite};">
    <tr><td align="center" style="padding:36px 16px;">
      <table role="presentation" width="520" cellpadding="0" cellspacing="0" class="cac-card"
             style="width:520px;max-width:520px;background:${COR.superficie};border:1px solid ${COR.borda};
                    border-radius:18px;overflow:hidden;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <tr><td class="cac-pad" style="padding:30px 32px 20px;text-align:center;">
          ${cabecalhoMarca()}
        </td></tr>
        ${hero}
        <tr><td class="cac-pad" style="padding:30px 32px 10px;">
          <h1 class="cac-titulo" style="margin:0 0 16px;font-size:25px;line-height:1.28;letter-spacing:-.4px;color:${COR.texto};font-weight:800;">${c.titulo}</h1>
          ${corpoParaHtml(c.corpo)}
        </td></tr>
        <tr><td class="cac-pad" style="padding:0 32px 34px;text-align:center;">
          ${botao}
        </td></tr>
        <tr><td class="cac-pad" style="padding:20px 32px 26px;background:${COR.grafite};border-top:1px solid ${COR.borda};">
          <div style="font-size:12px;color:${COR.textoFraco};text-align:center;line-height:1.6;">
            <strong style="color:${COR.textoMedio};">Carteira CAC</strong> · seu acervo de CAC organizado e sempre à mão
          </div>
          ${rodapeDescadastro}
        </td></tr>
      </table>
      ${pixel}
    </td></tr>
  </table>
</body></html>`;

  const texto =
    `${c.titulo}\n\n${c.corpo}` +
    (c.ctaTexto && c.ctaUrl ? `\n\n${c.ctaTexto}: ${c.ctaUrl}` : '') +
    (c.unsubUrl ? `\n\n—\nVocê recebe este e-mail por ter uma conta na Carteira CAC.\nDescadastrar: ${c.unsubUrl}` : '');

  return { assunto: c.assunto, html, texto };
}
