'use client';

import { useEffect, useState } from 'react';

/**
 * Página "abrir no app": tenta abrir a tela via esquema `cacbrasil://` e, se o
 * app não assumir (não instalado / navegador bloqueou), cai na loja certa pela
 * plataforma. Padrão deferred-deep-link: dispara o esquema e arma um timeout de
 * fallback que é CANCELADO se a aba for escondida (sinal de que o app abriu).
 *
 * Serve o link curto `https://resgatar.carteiracac.com/<slug>` enviado no
 * WhatsApp — o https é clicável lá; o resto acontece aqui no clique.
 */
const APPLE = 'https://apps.apple.com/app/id6814230068';
const PLAY = 'https://play.google.com/store/apps/details?id=br.com.cacbrasil.carteira';
const DOWNLOAD = 'https://www.carteiracac.com/download';

function lojaDaPlataforma(): string {
  if (typeof navigator === 'undefined') return DOWNLOAD;
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return APPLE;
  if (/android/i.test(ua)) return PLAY;
  return DOWNLOAD;
}

export function AbrirNoApp({ deeplink, titulo }: { deeplink: string; titulo: string }) {
  const [demorou, setDemorou] = useState(false);

  useEffect(() => {
    let caiu = false;
    // Se o app abrir, o navegador vai pra segundo plano: cancela o fallback.
    const cancelar = () => {
      caiu = true;
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelar();
    });
    window.addEventListener('pagehide', cancelar);
    window.addEventListener('blur', cancelar);

    // Tenta abrir o app.
    window.location.href = deeplink;

    // App não assumiu em ~1,6s → leva pra loja. Mostra também o botão manual.
    const tLoja = setTimeout(() => {
      if (!caiu) window.location.href = lojaDaPlataforma();
    }, 1600);
    const tAviso = setTimeout(() => setDemorou(true), 2500);

    return () => {
      clearTimeout(tLoja);
      clearTimeout(tAviso);
      window.removeEventListener('pagehide', cancelar);
      window.removeEventListener('blur', cancelar);
    };
  }, [deeplink]);

  return (
    <div className="ab">
      <div className="ab-card">
        <img className="ab-logo" src="/logo.png" alt="" />
        <h1 className="ab-tit">Abrindo o Carteira CAC…</h1>
        <p className="ab-sub">{titulo}</p>
        <div className="ab-spin" aria-hidden />
        <a className="ab-btn" href={deeplink}>Abrir o app</a>
        {demorou && (
          <>
            <p className="ab-fall">Não abriu? Instale o app:</p>
            <div className="ab-lojas">
              <a className="ab-loja" href={APPLE}>App Store</a>
              <a className="ab-loja" href={PLAY}>Google Play</a>
            </div>
          </>
        )}
      </div>
      <style>{`
        .ab { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
          background: linear-gradient(160deg, #0B2E16, #16522A); color: #EAF3EC; }
        .ab-card { width: 100%; max-width: 380px; text-align: center; background: rgba(0,0,0,.18);
          border: 1px solid rgba(232,182,76,.22); border-radius: 18px; padding: 34px 26px; }
        .ab-logo { width: 64px; height: 64px; border-radius: 16px; margin-bottom: 18px; }
        .ab-tit { font-size: 22px; margin: 0 0 6px; letter-spacing: -.01em; }
        .ab-sub { color: #BFD8C6; font-size: 15px; margin: 0 0 22px; }
        .ab-spin { width: 30px; height: 30px; margin: 0 auto 24px; border-radius: 50%;
          border: 3px solid rgba(255,255,255,.18); border-top-color: #E8B64C; animation: ab-rot .8s linear infinite; }
        @keyframes ab-rot { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .ab-spin { animation: none; } }
        .ab-btn { display: inline-block; background: #E8B64C; color: #1A1403; font-weight: 800; font-size: 15px;
          padding: 13px 28px; border-radius: 12px; text-decoration: none; }
        .ab-btn:hover { filter: brightness(1.05); }
        .ab-fall { margin: 24px 0 10px; font-size: 13px; color: #BFD8C6; }
        .ab-lojas { display: flex; gap: 10px; justify-content: center; }
        .ab-loja { font-size: 13px; font-weight: 700; padding: 9px 16px; border-radius: 10px;
          border: 1px solid rgba(255,255,255,.25); color: #EAF3EC; text-decoration: none; }
        .ab-loja:hover { background: rgba(255,255,255,.1); }
      `}</style>
    </div>
  );
}
