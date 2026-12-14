#!/usr/bin/env node
// Máquina de SMS — validação (máx. 100/dia). Envia DO SEU NÚMERO.
//
// Modos (config.json -> "modo"):
//   "adb"    -> roda no computador com o celular no USB; abre o compositor já
//               preenchido e toca em enviar (usa o seu chip). Requer adb.
//   "termux" -> roda no Android, no Termux, via termux-sms-send.
//   "smsdev"/"comtele" -> provedor (precisa SMS_API_KEY).
//
// Teto diário, ritmo, janela de horário, link rastreável (?ref=sms) e retomada.
// dryRun por padrão: no modo adb, abre o compositor mas NÃO toca em enviar.
//
//   node disparar.mjs --dry     (simula / só abre o compositor)
//   node disparar.mjs --real    (envia de verdade)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const LISTA = path.join(__dirname, '..', 'contatos', 'contatos.csv');
const STATE = path.join(__dirname, 'estado.json');
const LOG = path.join(__dirname, 'enviados.log');

const ARGS = new Set(process.argv.slice(2));
const DRY = ARGS.has('--dry') ? true : ARGS.has('--real') ? false : CFG.dryRun !== false;
const API_KEY = process.env.SMS_API_KEY || CFG.apiKey || '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => Math.floor(a + Math.random() * (b - a));
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const log = (...a) => console.log(`[${new Date().toLocaleTimeString()}]`, ...a);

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
  const txt = fs.readFileSync(LISTA, 'utf8').replace(/^﻿/, '');
  const linhas = txt.split(/\r?\n/).filter((l) => l.trim());
  const nums = [];
  for (let i = 1; i < linhas.length; i++) {
    const n = (parseLinha(linhas[i])[0] || '').replace(/[^\d]/g, '');
    if (n) nums.push(n);
  }
  return Array.from(new Set(nums));
}

function carregarEstado() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    if (s.date !== hoje()) { s.date = hoje(); s.enviadosHoje = 0; }
    s.processados = new Set(s.processados || []);
    return s;
  } catch {
    return { date: hoje(), enviadosHoje: 0, processados: new Set() };
  }
}
function salvarEstado(s) {
  fs.writeFileSync(STATE, JSON.stringify({ date: s.date, enviadosHoje: s.enviadosHoje, processados: Array.from(s.processados) }, null, 2));
}
function registrar(numero, status, resp) {
  fs.appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), numero, status, dry: DRY, resp }) + '\n');
}
function dentroDoHorario() {
  const h = new Date().getHours();
  const { start, end } = CFG.activeHours || { start: 0, end: 24 };
  return h >= start && h < end;
}

// ===================== MODO ADB (seu número, via USB) =====================
function adb(args) { return spawnSync('adb', args, { encoding: 'utf8' }); }
function adbShell(cmd) { return spawnSync('adb', ['shell', cmd], { encoding: 'utf8' }); }

function adbDisponivel() {
  const r = adb(['get-state']);
  return r.status === 0 && /device/.test((r.stdout || '').trim());
}
function abrirAppMensagens() {
  adbShell('input keyevent KEYCODE_WAKEUP');
  adbShell(`monkey -p ${CFG.adb.pacoteSms} -c android.intent.category.LAUNCHER 1`);
}
async function enviarAdb(numero, texto) {
  const body = "'" + texto.replace(/'/g, "'\\''") + "'";
  adbShell(`am start -a android.intent.action.SENDTO -d "smsto:+${numero}" --es sms_body ${body}`);
  await sleep(CFG.adb.abrirMs || 2800);
  if (DRY) return { ok: true, resp: 'dry: compositor aberto, não enviei' };
  // guarda: só toca em enviar se o app de mensagens estiver em foco
  const foco = (adbShell('dumpsys window | grep mCurrentFocus').stdout || '');
  if (foco.indexOf(CFG.adb.pacoteSms) < 0) {
    return { ok: false, resp: 'compositor não abriu (foco != ' + CFG.adb.pacoteSms + ')' };
  }
  adbShell(`input tap ${CFG.adb.sendTapX} ${CFG.adb.sendTapY}`);
  await sleep(CFG.adb.depoisEnviarMs || 1500);
  return { ok: true, resp: 'tap enviar' };
}

// ===================== MODO TERMUX (seu número, no Android) ================
function enviarTermux(numero, texto) {
  const args = ['-n', '+' + numero];
  if (CFG.simSlot !== null && CFG.simSlot !== undefined) args.push('-s', String(CFG.simSlot));
  args.push(texto);
  const r = spawnSync('termux-sms-send', args, { encoding: 'utf8' });
  if (r.error) return { ok: false, resp: 'erro:' + r.error.message };
  return { ok: r.status === 0, resp: (r.stderr || r.stdout || ('exit ' + r.status)).toString().slice(0, 200) };
}

// ===================== MODO PROVEDOR (alternativo) ========================
async function enviarProvedor(numero, texto) {
  if (CFG.provider === 'smsdev') {
    const url = `https://api.smsdev.com.br/v1/send?key=${encodeURIComponent(API_KEY)}&type=9&number=${numero}&msg=${encodeURIComponent(texto)}`;
    const j = await (await fetch(url)).json().catch(() => ({}));
    return { ok: String(j.situacao || '').toUpperCase() === 'OK', resp: JSON.stringify(j).slice(0, 200) };
  }
  if (CFG.provider === 'comtele') {
    const j = await (await fetch('https://sms.comtele.com.br/api/v2/send', {
      method: 'POST', headers: { 'content-type': 'application/json', 'auth-key': API_KEY },
      body: JSON.stringify({ Receivers: numero, Content: texto }),
    })).json().catch(() => ({}));
    return { ok: !!j.Success, resp: JSON.stringify(j).slice(0, 200) };
  }
  throw new Error('provider desconhecido: ' + CFG.provider);
}

async function enviarSMS(numero, texto) {
  if (CFG.modo === 'adb') return enviarAdb(numero, texto);
  if (CFG.modo === 'termux') return enviarTermux(numero, texto);
  return enviarProvedor(numero, texto);
}

async function run() {
  if (CFG.modo === 'adb') {
    if (!adbDisponivel()) { log('ERRO: nenhum dispositivo adb. Conecte o celular (USB, depuração ligada) e rode "adb devices".'); return; }
    abrirAppMensagens();
    await sleep(2000);
  } else if (CFG.modo !== 'termux' && !DRY && !API_KEY) {
    log('ERRO: modo provedor precisa de SMS_API_KEY.'); return;
  }
  if (!dentroDoHorario()) { log(`Fora da janela (${CFG.activeHours.start}h-${CFG.activeHours.end}h). Saindo.`); return; }

  const estado = carregarEstado();
  const meta = Math.min(CFG.perRun || 100, Math.max(0, (CFG.dailyLimit || 100) - estado.enviadosHoje));
  if (meta <= 0) { log(`Teto diário (${CFG.dailyLimit}) já atingido hoje.`); return; }

  const numeros = carregarNumeros().filter((n) => !estado.processados.has(n));
  const alvo = numeros.slice(0, meta);
  log(`MODO: ${DRY ? 'DRY-RUN' : 'REAL'} (${CFG.modo}). Processando ${alvo.length}. Hoje: ${estado.enviadosHoje}/${CFG.dailyLimit}. Restam: ${numeros.length}.`);
  if (!alvo.length) { log('Ninguém novo para enviar.'); return; }

  let ok = 0, falha = 0;
  for (let i = 0; i < alvo.length; i++) {
    const numero = alvo[i];
    const texto = CFG.mensagem.replace('{link}', CFG.link);
    let r;
    try { r = await enviarSMS(numero, texto); }
    catch (e) { r = { ok: false, resp: 'erro:' + e.message }; }
    log(`${r.ok ? 'OK  ' : 'FALHA'} ${numero}  ${r.resp}`);
    r.ok ? ok++ : falha++;
    estado.processados.add(numero);
    estado.enviadosHoje++;
    registrar(numero, r.ok ? 'ok' : 'falha', r.resp);
    salvarEstado(estado);

    if (!dentroDoHorario()) { log('Saiu da janela. Encerrando.'); break; }
    if (i < alvo.length - 1) {
      const d = rand((CFG.minDelaySec || 20) * 1000, (CFG.maxDelaySec || 45) * 1000);
      log(`aguardando ${Math.round(d / 1000)}s…`);
      await sleep(d);
    }
  }
  log(`\nFim. Nesta execução: ${ok} ok, ${falha} falha${DRY ? ' (simulado)' : ''}. Total hoje: ${estado.enviadosHoje}/${CFG.dailyLimit}.`);
  log(`Adesão: meça pelos acessos a ${CFG.link} (ref=sms nos logs do site).`);
}

run();
