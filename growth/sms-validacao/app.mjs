#!/usr/bin/env node
// App local (abre no navegador) para disparo de SMS de validação pelo SEU
// número, via ADB (celular no USB). Carrega a lista, você define mensagem e
// intervalos, executa e gera uma lista de resultados (baixável).
//
//   node app.mjs       -> sobe em http://localhost:7812
//
// Zero dependências (Node 24). dryRun abre o compositor sem tocar em enviar.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const LISTA = path.join(__dirname, '..', 'contatos', 'contatos.csv');
const STATE = path.join(__dirname, 'estado.json');
const RESCSV = path.join(__dirname, 'resultados.csv');
const PORT = 7812;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => Math.floor(a + Math.random() * (b - a));
const agora = () => new Date().toISOString();

// ---------- csv / estado ----------
function parseLinha(l) {
  const c = []; let cur = '', dentro = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (dentro) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else dentro = false; } else cur += ch; }
    else { if (ch === '"') dentro = true; else if (ch === ';') { c.push(cur); cur = ''; } else cur += ch; }
  }
  c.push(cur); return c;
}
function carregarNumeros() {
  try {
    const txt = fs.readFileSync(LISTA, 'utf8').replace(/^﻿/, '');
    const linhas = txt.split(/\r?\n/).filter((l) => l.trim());
    const nums = [];
    for (let i = 1; i < linhas.length; i++) {
      const n = (parseLinha(linhas[i])[0] || '').replace(/[^\d]/g, '');
      if (n) nums.push(n);
    }
    return Array.from(new Set(nums));
  } catch { return []; }
}
function carregarProcessados() {
  try { return new Set(JSON.parse(fs.readFileSync(STATE, 'utf8')).processados || []); }
  catch { return new Set(); }
}
function salvarProcessados(set) {
  fs.writeFileSync(STATE, JSON.stringify({ processados: Array.from(set) }, null, 2));
}

// ---------- adb ----------
const ADBBIN = (CFG.adbPath && fs.existsSync(CFG.adbPath)) ? CFG.adbPath : 'adb';
function adb(args) { return spawnSync(ADBBIN, args, { encoding: 'utf8' }); }
function adbShell(cmd) { return spawnSync(ADBBIN, ['shell', cmd], { encoding: 'utf8' }); }
function adbDisponivel() { const r = adb(['get-state']); return r.status === 0 && /device/.test((r.stdout || '').trim()); }
function abrirMensagens() { adbShell('input keyevent KEYCODE_WAKEUP'); adbShell(`monkey -p ${CFG.adb.pacoteSms} -c android.intent.category.LAUNCHER 1`); }
async function enviarAdb(numero, texto, dry, coord) {
  const body = "'" + texto.replace(/'/g, "'\\''") + "'";
  adbShell(`am start -a android.intent.action.SENDTO -d "smsto:+${numero}" --es sms_body ${body}`);
  await sleep(CFG.adb.abrirMs || 2800);
  if (dry) return { ok: true, resp: 'dry: compositor aberto' };
  const foco = (adbShell('dumpsys window | grep mCurrentFocus').stdout || '');
  if (foco.indexOf(CFG.adb.pacoteSms) < 0) return { ok: false, resp: 'compositor não abriu' };
  adbShell(`input tap ${coord.x} ${coord.y}`);
  await sleep(CFG.adb.depoisEnviarMs || 1500);
  return { ok: true, resp: 'enviado' };
}

// ---------- termux (envio DIRETO, sem UI) ----------
function termuxDisponivel() {
  if (fs.existsSync('/data/data/com.termux/files/usr/bin/termux-sms-send')) return true;
  const r = spawnSync('sh', ['-c', 'command -v termux-sms-send'], { encoding: 'utf8' });
  return r.status === 0 && (r.stdout || '').trim() !== '';
}
function enviarTermux(numero, texto, dry) {
  if (dry) return { ok: true, resp: 'dry: não enviei' };
  const args = ['-n', '+' + numero];
  if (CFG.simSlot !== null && CFG.simSlot !== undefined) args.push('-s', String(CFG.simSlot));
  args.push(texto);
  const r = spawnSync('termux-sms-send', args, { encoding: 'utf8' });
  if (r.error) return { ok: false, resp: 'erro:' + r.error.message };
  return { ok: r.status === 0, resp: ((r.stderr || r.stdout || '').trim() || 'enviado').slice(0, 160) };
}

function ambientePronto() { return CFG.modo === 'adb' ? adbDisponivel() : termuxDisponivel(); }
async function enviar(numero, texto, dry, coord) {
  if (CFG.modo === 'adb') return enviarAdb(numero, texto, dry, coord);
  return enviarTermux(numero, texto, dry);
}

// ---------- engine ----------
const S = { rodando: false, parar: false, total: 0, feitos: 0, ok: 0, falha: 0, dry: true, logs: [], resultados: [] };
function addLog(m) { S.logs.push('[' + new Date().toLocaleTimeString() + '] ' + m); if (S.logs.length > 300) S.logs.shift(); }
function addResultado(numero, status, resp) {
  const r = { numero, status, resp, t: agora() };
  S.resultados.push(r);
  const esc = (v) => /[;"\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
  if (!fs.existsSync(RESCSV)) fs.writeFileSync(RESCSV, '﻿numero;status;resposta;quando\r\n');
  fs.appendFileSync(RESCSV, [esc(numero), status, esc(resp), r.t].join(';') + '\r\n');
}
async function sleepCancelavel(ms) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (S.parar) return; await sleep(Math.min(500, fim - Date.now())); }
}

async function rodar(opts) {
  S.rodando = true; S.parar = false; S.feitos = 0; S.ok = 0; S.falha = 0; S.dry = opts.dryRun; S.logs = []; S.resultados = [];
  try {
    if (!ambientePronto()) {
      addLog(CFG.modo === 'adb'
        ? 'ERRO: nenhum dispositivo adb conectado.'
        : 'ERRO: termux-sms-send não encontrado. Rode este app DENTRO do Termux, com o Termux:API instalado e permissão de SMS concedida.');
      return;
    }
    if (CFG.modo === 'adb') { abrirMensagens(); await sleep(1500); }

    const processados = carregarProcessados();
    const numeros = carregarNumeros().filter((n) => !processados.has(n));
    const alvo = numeros.slice(0, opts.limite);
    S.total = alvo.length;
    addLog(`${opts.dryRun ? 'SIMULAÇÃO' : 'ENVIO REAL'} — ${alvo.length} número(s). Restam na lista: ${numeros.length}.`);
    if (!alvo.length) { addLog('Ninguém novo para enviar.'); return; }

    for (let i = 0; i < alvo.length; i++) {
      if (S.parar) { addLog('Parado pelo usuário.'); break; }
      const numero = alvo[i];
      const texto = opts.mensagem.replace('{link}', opts.link);
      let r;
      try { r = await enviar(numero, texto, opts.dryRun, opts.coord); }
      catch (e) { r = { ok: false, resp: 'erro:' + e.message }; }
      S.feitos++; r.ok ? S.ok++ : S.falha++;
      addResultado(numero, r.ok ? 'ok' : 'falha', r.resp);
      addLog(`${r.ok ? 'OK ' : 'FALHA'} ${numero} — ${r.resp}`);
      processados.add(numero); salvarProcessados(processados);
      if (i < alvo.length - 1 && !S.parar) {
        const d = rand(opts.minDelay * 1000, opts.maxDelay * 1000);
        addLog(`aguardando ${Math.round(d / 1000)}s…`);
        await sleepCancelavel(d);
      }
    }
    addLog(`Fim. ${S.ok} ok, ${S.falha} falha${opts.dryRun ? ' (simulado)' : ''}.`);
  } finally { S.rodando = false; }
}

// ---------- HTTP ----------
function body(req) { return new Promise((res) => { let b = ''; req.on('data', (c) => b += c); req.on('end', () => res(b)); }); }
function json(res, o, code = 200) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }

const HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>SMS Validação — Carteira CAC</title>
<style>
:root{--bg:#0b141a;--sf:#111b21;--sf2:#202c33;--ln:#2a3942;--ink:#e9edef;--mut:#8696a0;--grn:#00a884}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:22px}
h1{font-size:18px;margin:0 0 4px}.sub{color:var(--mut);font-size:13px;margin:0 0 18px}
.card{background:var(--sf);border:1px solid var(--ln);border-radius:12px;padding:16px;margin-bottom:16px}
label{display:block;font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:.05em;margin:0 0 6px}
textarea,input,select{width:100%;background:var(--sf2);border:1px solid var(--ln);color:var(--ink);border-radius:8px;padding:9px 11px;font:inherit}
textarea{min-height:70px;resize:vertical}
.row{display:flex;gap:12px;flex-wrap:wrap}.row>div{flex:1;min-width:120px}
.chk{display:flex;align-items:center;gap:8px;margin-top:10px}.chk input{width:auto}
.btns{display:flex;gap:10px;margin-top:14px}
button{border:0;border-radius:9px;padding:11px 18px;font-weight:700;cursor:pointer}
.go{background:var(--grn);color:#06130d}.stop{background:#3a2a2a;color:#f3b4b4}button:disabled{opacity:.5;cursor:default}
.bar{height:8px;background:var(--sf2);border-radius:99px;overflow:hidden;margin:10px 0}
.bar>i{display:block;height:100%;background:var(--grn);width:0}
.stat{display:flex;gap:18px;color:var(--mut);font-size:13px;margin-bottom:8px}.stat b{color:var(--ink)}
pre{background:#0a1218;border:1px solid var(--ln);border-radius:8px;padding:10px;max-height:180px;overflow:auto;font-size:12px;margin:0}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--ln)}
th{color:var(--mut);font-weight:600}.ok{color:#8fd19e}.fa{color:#f3b4b4}
a.dl{color:var(--grn);font-size:13px}
small{color:var(--mut)}
</style></head><body><div class="wrap">
<h1>SMS Validação — Carteira CAC</h1>
<p class="sub">Envio direto pelo seu número (sem abrir conversa). Teste pequeno pra medir adesão. <b id="adb"></b></p>

<div class="card">
  <label>Mensagem (use {link})</label>
  <textarea id="msg"></textarea>
  <div class="row" style="margin-top:10px">
    <div><label>Link rastreável</label><input id="link"></div>
  </div>
  <div class="row" style="margin-top:10px">
    <div><label>Intervalo mín (s)</label><input id="min" type="number" value="20"></div>
    <div><label>Intervalo máx (s)</label><input id="max" type="number" value="45"></div>
    <div><label>Limite deste disparo</label><input id="lim" type="number" value="100"></div>
  </div>
  <label class="chk"><input type="checkbox" id="dry" checked> Simular (não envia, só registra)</label>
  <div class="btns">
    <button class="go" id="start">Executar</button>
    <button class="stop" id="stopb" disabled>Parar</button>
    <a class="dl" href="/api/resultados.csv" id="dl" style="margin-left:auto;align-self:center">⬇ baixar resultados</a>
  </div>
  <small id="listinfo"></small>
</div>

<div class="card">
  <div class="stat"><span>Progresso: <b id="p">0/0</b></span><span>OK: <b id="ok" class="ok">0</b></span><span>Falha: <b id="fa" class="fa">0</b></span><span id="run"></span></div>
  <div class="bar"><i id="barfill"></i></div>
  <pre id="log"></pre>
</div>

<div class="card">
  <label>Resultados</label>
  <div style="max-height:260px;overflow:auto"><table><thead><tr><th>#</th><th>Número</th><th>Status</th><th>Resposta</th></tr></thead><tbody id="tb"></tbody></table></div>
</div>
</div>
<script>
const $=id=>document.getElementById(id);
async function initLista(){const r=await fetch('/api/info').then(r=>r.json());const prontoTxt=r.pronto?'● pronto ('+r.modo+')':(r.modo==='termux'?'● Termux:API não encontrado':'● sem celular no USB');$('adb').textContent=prontoTxt;$('adb').style.color=r.pronto?'#8fd19e':'#f3b4b4';$('listinfo').textContent=r.total+' números na lista • '+r.processados+' já processados (não reenvia)';$('msg').value=r.mensagem;$('link').value=r.link;}
$('start').onclick=async()=>{
  const opts={mensagem:$('msg').value,link:$('link').value,minDelay:+$('min').value,maxDelay:+$('max').value,limite:+$('lim').value,dryRun:$('dry').checked};
  const r=await fetch('/api/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(opts)}).then(r=>r.json());
  if(!r.ok){alert(r.erro||'não iniciou');return;}
};
$('stopb').onclick=()=>fetch('/api/stop',{method:'POST'});
function pint(){fetch('/api/status').then(r=>r.json()).then(s=>{
  $('p').textContent=s.feitos+'/'+s.total;$('ok').textContent=s.ok;$('fa').textContent=s.falha;
  $('barfill').style.width=(s.total?Math.round(100*s.feitos/s.total):0)+'%';
  $('run').textContent=s.rodando?'em execução…':'parado';
  $('start').disabled=s.rodando;$('stopb').disabled=!s.rodando;
  $('log').textContent=s.logs.join('\\n');$('log').scrollTop=9e9;
  $('tb').innerHTML=s.resultados.slice(-200).map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+x.numero+'</td><td class="'+(x.status==='ok'?'ok':'fa')+'">'+x.status+'</td><td><small>'+x.resp+'</small></td></tr>').join('');
});}
initLista();setInterval(pint,1500);pint();
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'GET' && u.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(HTML); }
  if (req.method === 'GET' && u.pathname === '/api/info') {
    return json(res, { modo: CFG.modo, pronto: ambientePronto(), total: carregarNumeros().length, processados: carregarProcessados().size, mensagem: CFG.mensagem, link: CFG.link });
  }
  if (req.method === 'GET' && u.pathname === '/api/status') {
    return json(res, { rodando: S.rodando, total: S.total, feitos: S.feitos, ok: S.ok, falha: S.falha, logs: S.logs, resultados: S.resultados });
  }
  if (req.method === 'POST' && u.pathname === '/api/start') {
    if (S.rodando) return json(res, { ok: false, erro: 'já está rodando' }, 409);
    const o = JSON.parse(await body(req) || '{}');
    const opts = {
      mensagem: o.mensagem || CFG.mensagem, link: o.link || CFG.link,
      minDelay: Math.max(1, +o.minDelay || 20), maxDelay: Math.max(2, +o.maxDelay || 45),
      limite: Math.min(+o.limite || 100, CFG.dailyLimit || 100), dryRun: o.dryRun !== false,
      coord: { x: CFG.adb.sendTapX, y: CFG.adb.sendTapY },
    };
    rodar(opts);
    return json(res, { ok: true });
  }
  if (req.method === 'POST' && u.pathname === '/api/stop') { S.parar = true; return json(res, { ok: true }); }
  if (req.method === 'GET' && u.pathname === '/api/resultados.csv') {
    if (!fs.existsSync(RESCSV)) { res.writeHead(404); return res.end('sem resultados ainda'); }
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="resultados.csv"' });
    return res.end(fs.readFileSync(RESCSV));
  }
  res.writeHead(404); res.end('404');
});
server.listen(PORT, () => console.log('App em http://localhost:' + PORT + '  (Ctrl+C para sair)'));
