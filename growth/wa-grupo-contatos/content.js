// Lê os membros do grupo ABERTO no WhatsApp Web direto da tela (DOM) e exporta
// para CSV. Não depende dos módulos internos do WhatsApp (que mudam a cada
// atualização) — por isso é estável. Painel 100% visual, sem console.
//
// Limitação honesta: para contatos SALVOS no seu celular, o WhatsApp mostra o
// NOME na tela (não o número) — esses saem sem número (a extensão reporta
// quantos). Para quem não está salvo, o número aparece normalmente.
(function () {
  'use strict';

  const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  const COLUNAS = [
    { key: 'numero', cab: 'numero', label: 'número' },
    { key: 'nome', cab: 'nome', label: 'nome' },
    { key: 'grupo', cab: 'nome_do_grupo', label: 'nome do grupo' },
  ];
  const SEPS = [
    { v: ';', label: 'Ponto e vírgula ( ; )' },
    { v: ',', label: 'Vírgula ( , )' },
    { v: '\t', label: 'Tabulação (TSV)' },
  ];

  let aguardando = false;

  // ---------- estilos ----------
  const css = document.createElement('style');
  css.textContent = `
  #wax{position:fixed;right:18px;bottom:18px;z-index:2147483647;width:320px;
    background:#111b21;color:#e9edef;font:13px/1.45 -apple-system,Segoe UI,Roboto,sans-serif;
    border:1px solid #2a3942;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.55);overflow:hidden}
  #wax *{box-sizing:border-box}
  #wax-head{display:flex;align-items:center;justify-content:space-between;background:#202c33;padding:11px 13px;cursor:pointer;user-select:none}
  #wax-head b{font-size:13.5px}
  #wax-min{color:#8696a0;font-size:16px;line-height:1}
  #wax-body{padding:12px 13px;max-height:74vh;overflow:auto}
  #wax .passos{color:#aebac1;font-size:12.5px;margin:0 0 4px;padding-left:16px}
  #wax .passos li{margin-bottom:3px}
  #wax .sec{margin-top:13px;padding-top:12px;border-top:1px solid #2a3942}
  #wax .tit{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#8696a0;margin-bottom:8px}
  #wax select{width:100%;background:#2a3942;color:#e9edef;border:0;border-radius:8px;padding:8px 10px;font-size:13px;outline:none}
  #wax label{cursor:pointer}
  #wax .lin{display:flex;gap:8px;align-items:center}
  #wax .cols{display:flex;flex-wrap:wrap;gap:6px 14px}
  #wax .cols label{display:flex;gap:6px;align-items:center}
  #wax-go{width:100%;margin-top:14px;background:#00a884;color:#06130d;border:0;border-radius:9px;padding:11px;font-weight:800;font-size:13.5px;cursor:pointer}
  #wax-go:disabled{opacity:.55;cursor:default}
  #wax-st{margin-top:10px;font-size:12px;color:#8696a0;min-height:16px}
  #wax.min #wax-body{display:none}
  `;
  document.documentElement.appendChild(css);

  const el = document.createElement('div');
  el.id = 'wax';
  el.innerHTML = `
    <div id="wax-head"><b>Exportar contatos do grupo</b><span id="wax-min">▾</span></div>
    <div id="wax-body">
      <ol class="passos">
        <li>Abra o <b>grupo</b>.</li>
        <li>Clique no <b>nome do grupo</b> (abre os Dados) e role até <b>Membros</b> — ou toque em <b>Ver tudo</b>.</li>
        <li>Clique em <b>Exportar</b> abaixo.</li>
      </ol>

      <div class="sec">
        <div class="tit">Opções</div>
        <label class="lin"><input type="checkbox" id="wax-semadmin"> <span>Remover administradores</span></label>
      </div>

      <div class="sec">
        <div class="tit">Formato do CSV</div>
        <div class="cols" id="wax-cols"></div>
        <div style="margin-top:9px"><select id="wax-sep"></select></div>
        <label class="lin" style="margin-top:9px"><input type="checkbox" id="wax-cab" checked> <span>Incluir cabeçalho</span></label>
      </div>

      <button id="wax-go">Exportar grupo aberto</button>
      <div id="wax-st">Abra um grupo e a lista de membros, depois clique em exportar.</div>
    </div>`;

  const whenBody = setInterval(function () {
    if (document.body) { clearInterval(whenBody); document.body.appendChild(el); iniciar(); }
  }, 400);

  function $(id) { return document.getElementById(id); }
  function status(msg) { const e = $('wax-st'); if (e) e.textContent = msg; }

  function iniciar() {
    const cw = $('wax-cols');
    COLUNAS.forEach(function (c) {
      const l = document.createElement('label');
      l.innerHTML = `<input type="checkbox" class="wax-col" value="${c.key}" checked> <span>${c.label}</span>`;
      cw.appendChild(l);
    });
    SEPS.forEach(function (sp) {
      const o = document.createElement('option');
      o.value = sp.v; o.textContent = sp.label; $('wax-sep').appendChild(o);
    });
    $('wax-head').addEventListener('click', function () {
      el.classList.toggle('min');
      $('wax-min').textContent = el.classList.contains('min') ? '▸' : '▾';
    });
    $('wax-go').addEventListener('click', exportar);
  }

  // ---------- localizar a lista de membros na tela ----------
  function scrollableAncestor(node) {
    let n = node.parentElement;
    while (n) {
      const st = getComputedStyle(n);
      if (/(auto|scroll)/.test(st.overflowY) && n.scrollHeight > n.clientHeight + 4) return n;
      n = n.parentElement;
    }
    return null;
  }

  // Container rolável (fora da lista de conversas à esquerda) com mais listitems.
  function acharListaMembros() {
    const itens = Array.from(document.querySelectorAll('div[role="listitem"]'))
      .filter(function (it) { return !it.closest('#pane-side') && !it.closest('#side'); });
    const mapa = new Map();
    itens.forEach(function (it) {
      const sc = scrollableAncestor(it);
      if (sc) mapa.set(sc, (mapa.get(sc) || 0) + 1);
    });
    let best = null, max = 0;
    mapa.forEach(function (c, node) { if (c > max) { max = c; best = node; } });
    // se não houver scroll (grupo pequeno), usa o container do próprio drawer
    if (!best && itens.length) best = itens[0].parentElement;
    return best;
  }

  function pegarNomeGrupo() {
    const h = document.querySelector('#main header span[dir="auto"][title]') ||
              document.querySelector('#main header span[dir="auto"]');
    if (h) return (h.getAttribute('title') || h.textContent || '').trim() || 'grupo';
    return 'grupo';
  }

  // tentativa best-effort de abrir os Dados do grupo + lista de membros
  async function tentarAbrir() {
    const header = document.querySelector('#main header');
    if (header) { header.click(); await sleep(650); }
    const botoes = Array.from(document.querySelectorAll('div[role="button"],button,span'));
    const vt = botoes.find(function (b) {
      return /ver tudo|ver todos|view all|\d+\s+(membros|participantes|members|participants)/i.test((b.textContent || '').trim());
    });
    if (vt) { vt.click(); await sleep(750); }
  }

  function ehNumero(t) { return /^\+?\d[\d\s().-]{6,}$/.test(t); }

  function ehAdmin(row) {
    return Array.from(row.querySelectorAll('span,div')).some(function (e) {
      const t = (e.textContent || '').trim();
      return /^(admin( do grupo)?|administrador( do grupo)?|group admin)$/i.test(t);
    });
  }

  function coletarVisiveis(cont, vistos) {
    cont.querySelectorAll('div[role="listitem"]').forEach(function (row) {
      const span = row.querySelector('span[dir="auto"][title]') || row.querySelector('span[dir="auto"]');
      if (!span) return;
      const texto = (span.getAttribute('title') || span.textContent || '').trim();
      if (!texto || vistos.has(texto)) return; // "Você" (você mesmo) também é mantido
      const num = ehNumero(texto);
      vistos.set(texto, {
        numero: num ? texto.replace(/[^\d]/g, '') : '',
        nome: num ? '' : texto,
        admin: ehAdmin(row),
      });
    });
  }

  async function rolarEColetar(cont) {
    const vistos = new Map();
    let estavel = 0, ultimo = -1;
    for (let i = 0; i < 500 && estavel < 4; i++) {
      coletarVisiveis(cont, vistos);
      cont.scrollTop = Math.min(cont.scrollTop + Math.max(cont.clientHeight * 0.8, 200), cont.scrollHeight);
      await sleep(220);
      status('Lendo membros… ' + vistos.size);
      if (cont.scrollTop === ultimo) estavel++; else estavel = 0;
      ultimo = cont.scrollTop;
    }
    coletarVisiveis(cont, vistos);
    return Array.from(vistos.values());
  }

  // ---------- exportar ----------
  async function exportar() {
    if (aguardando) return;
    const cols = Array.from(document.querySelectorAll('.wax-col:checked')).map(function (c) { return c.value; });
    if (!cols.length) { status('Escolha ao menos uma coluna no formato.'); return; }

    aguardando = true; $('wax-go').disabled = true;
    try {
      let cont = acharListaMembros();
      if (!cont) { status('Tentando abrir a lista de membros…'); await tentarAbrir(); cont = acharListaMembros(); }
      if (!cont) {
        status('Não achei a lista. Abra o grupo → clique no nome do grupo → role até "Membros" (ou "Ver tudo") e clique de novo.');
        return;
      }
      const nomeGrupo = pegarNomeGrupo();
      status('Lendo membros…');
      const membros = await rolarEColetar(cont);
      if (!membros.length) {
        status('Não li nenhum membro. Deixe a lista de membros visível na tela e tente de novo.');
        return;
      }
      gerarCSV(nomeGrupo, membros, cols);
    } finally {
      aguardando = false; $('wax-go').disabled = false;
    }
  }

  function gerarCSV(nomeGrupo, membros, cols) {
    const semAdmin = $('wax-semadmin').checked;
    const sep = $('wax-sep').value;
    const comCab = $('wax-cab').checked;

    let linhas = membros.slice();
    if (semAdmin) linhas = linhas.filter(function (m) { return !m.admin; });
    const comNum = linhas.filter(function (m) { return m.numero; }).length;
    const semNum = linhas.length - comNum;

    const esc = function (v) {
      v = (v == null ? '' : String(v));
      const precisa = v.indexOf(sep) >= 0 || v.indexOf('"') >= 0 || /[\n\r]/.test(v);
      return precisa ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const defs = COLUNAS.filter(function (c) { return cols.indexOf(c.key) >= 0; });
    const out = [];
    if (comCab) out.push(defs.map(function (c) { return c.cab; }).join(sep));
    linhas.forEach(function (l) {
      const linha = { numero: l.numero, nome: l.nome, grupo: nomeGrupo };
      out.push(defs.map(function (c) { return esc(linha[c.key]); }).join(sep));
    });

    const ext = sep === '\t' ? 'tsv' : 'csv';
    const blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'contatos_' + safe(nomeGrupo) + '.' + ext;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);

    status('Pronto! ' + linhas.length + ' membros exportados' + (semAdmin ? ' (sem admins)' : '') +
      '. ' + comNum + ' com número' + (semNum ? ', ' + semNum + ' só com nome (contatos salvos no seu celular)' : '') + '.');
  }

  function safe(nome) {
    return String(nome || 'grupo').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'grupo';
  }
})();
