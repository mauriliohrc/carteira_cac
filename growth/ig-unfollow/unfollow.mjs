#!/usr/bin/env node
// Helper de unfollow LENTO e SUPERVISIONADO para o Instagram.
//
// Filosofia de seguranca:
//  - Login MANUAL. A senha nunca entra no codigo nem fica salva aqui.
//    A sessao fica no perfil persistente ./.profile (gitignored).
//  - Ritmo humano: delays aleatorios, teto por sessao e por dia, pausas
//    longas entre lotes, janela de horario.
//  - dryRun por padrao: simula sem desfazer nada.
//
// AINDA ASSIM isto automatiza o Instagram e viola os Termos de Uso; existe
// risco real de bloqueio/suspensao da conta. Use por sua conta e risco.
//
// Uso:
//   npm run login   -> abre o navegador so pra voce logar manualmente
//   npm run dry     -> roda em modo simulacao (nao desfaz nada)
//   npm start       -> roda de verdade (respeita dryRun do config.json)

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const PROFILE_DIR = path.join(__dirname, '.profile');
const STATE_FILE = path.join(__dirname, 'state.json');
const LOG_FILE = path.join(__dirname, 'unfollowed.log');

const ARGS = new Set(process.argv.slice(2));
const LOGIN_ONLY = ARGS.has('--login-only');
// --dry forca simulacao; --real forca valendo; senao usa dryRun do config.json
const DRY = ARGS.has('--dry') ? true : ARGS.has('--real') ? false : CONFIG.dryRun === true;

const WHITELIST = new Set((CONFIG.whitelist || []).map((u) => u.toLowerCase()));

// ---------- utils ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(min + Math.random() * (max - min));
const now = () => new Date();
const todayKey = () => {
  const d = now();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const log = (...a) => console.log(`[${new Date().toLocaleTimeString()}]`, ...a);

function waitForEnter(msg) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`\n${msg}\n> pressione ENTER para continuar... `, () => {
      rl.close();
      resolve();
    });
  });
}

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (s.date !== todayKey()) return { date: todayKey(), count: 0 };
    return s;
  } catch {
    return { date: todayKey(), count: 0 };
  }
}
function saveState(s) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}
function logUnfollow(username) {
  const line = JSON.stringify({ t: new Date().toISOString(), username, dry: DRY }) + '\n';
  fs.appendFileSync(LOG_FILE, line);
}

function withinActiveHours() {
  const h = now().getHours();
  const { start, end } = CONFIG.activeHours || { start: 0, end: 24 };
  return h >= start && h < end;
}

// ---------- instagram ----------
async function ensureLoggedIn(page) {
  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  // fecha cookie banner se existir
  for (const label of ['Permitir todos os cookies', 'Allow all cookies', 'Aceitar tudo']) {
    const b = page.getByRole('button', { name: label });
    if (await b.count()) { await b.first().click().catch(() => {}); break; }
  }
  const loginField = page.locator('input[name="username"]');
  if (await loginField.count()) {
    await waitForEnter(
      'Nao detectei login. Faca login MANUALMENTE na janela do navegador (inclusive 2FA).\n' +
      'Quando o feed do Instagram estiver aberto e logado, volte aqui.'
    );
  } else {
    log('Sessao ja logada (perfil persistente).');
  }
}

// Abre a lista "Seguindo" do proprio perfil.
async function openFollowingDialog(page) {
  await page.goto(`https://www.instagram.com/${CONFIG.username}/`, { waitUntil: 'domcontentloaded' });
  await sleep(rand(2500, 4500));
  // o link "seguindo" tem href .../following/
  const link = page.locator(`a[href$="/following/"]`).first();
  if (await link.count()) {
    await link.click();
  } else {
    // fallback por texto
    const alt = page.getByRole('link', { name: /seguindo|following/i }).first();
    await alt.click();
  }
  // espera o dialog
  const dialog = page.locator('div[role="dialog"]').last();
  await dialog.waitFor({ state: 'visible', timeout: 15000 });
  await sleep(1500);
  return dialog;
}

// Dado um botao "Seguindo", descobre o @username da linha (pelo link do perfil).
async function usernameForButton(btn) {
  return btn.evaluate((el) => {
    // sobe ate a linha e pega o primeiro link de perfil
    let node = el;
    for (let i = 0; i < 8 && node; i++) {
      const a = node.querySelector && node.querySelector('a[href^="/"][role="link"], a[href^="/"]');
      if (a) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/^\/([^\/?]+)\/?$/);
        if (m) return m[1].toLowerCase();
      }
      node = node.parentElement;
    }
    return null;
  });
}

async function confirmUnfollow(page) {
  // apos clicar em "Seguindo" abre um sheet com botao vermelho "Deixar de seguir"
  const confirm = page.getByRole('button', { name: /deixar de seguir|unfollow/i }).last();
  await confirm.waitFor({ state: 'visible', timeout: 6000 });
  await sleep(rand(600, 1600));
  await confirm.click();
}

async function run() {
  if (!withinActiveHours()) {
    log(`Fora da janela de horario (${CONFIG.activeHours.start}h-${CONFIG.activeHours.end}h). Saindo.`);
    return;
  }

  const state = loadState();
  const remainingDaily = Math.max(0, (CONFIG.dailyLimit || 0) - state.count);
  if (!LOGIN_ONLY && remainingDaily <= 0) {
    log(`Teto diario (${CONFIG.dailyLimit}) ja atingido hoje. Volte amanha.`);
    return;
  }
  const sessionTarget = LOGIN_ONLY ? 0 : Math.min(CONFIG.sessionLimit || 0, remainingDaily);

  log(`MODO: ${DRY ? 'DRY-RUN (simulacao, nao desfaz nada)' : 'REAL'}`);
  if (!LOGIN_ONLY) log(`Meta desta sessao: ${sessionTarget} | ja feitos hoje: ${state.count}/${CONFIG.dailyLimit}`);

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: CONFIG.headless === true,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = context.pages()[0] || (await context.newPage());

  try {
    await ensureLoggedIn(page);
    if (LOGIN_ONLY) {
      log('Login pronto e salvo no perfil persistente. Pode fechar.');
      await waitForEnter('Login concluido. ENTER para fechar o navegador.');
      return;
    }

    const dialog = await openFollowingDialog(page);
    log('Lista "Seguindo" aberta.');

    const done = new Set();
    let count = 0;
    let sinceBatch = 0;
    let emptyScrolls = 0;

    while (count < sessionTarget) {
      // coleta os botoes "Seguindo" visiveis no dialog
      const buttons = dialog.getByRole('button', { name: /^seguindo$|^following$/i });
      const n = await buttons.count();
      let acted = false;

      for (let i = 0; i < n && count < sessionTarget; i++) {
        const btn = buttons.nth(i);
        if (!(await btn.isVisible().catch(() => false))) continue;
        const user = await usernameForButton(btn).catch(() => null);
        const key = user || `__idx_${i}`;
        if (done.has(key)) continue;

        if (user && WHITELIST.has(user)) {
          done.add(key);
          log(`pulando @${user} (whitelist)`);
          continue;
        }

        await btn.scrollIntoViewIfNeeded().catch(() => {});
        await sleep(rand(500, 1400));

        if (DRY) {
          log(`[DRY] desfaria @${user || '???'}`);
        } else {
          await btn.click();
          await confirmUnfollow(page);
          log(`unfollow @${user || '???'} OK`);
        }

        done.add(key);
        logUnfollow(user || '???');
        count++;
        sinceBatch++;
        acted = true;

        if (!DRY) {
          state.count++;
          saveState(state);
        }

        // pausa longa entre lotes
        if (sinceBatch >= (CONFIG.batchSize || 999) && count < sessionTarget) {
          const p = rand(CONFIG.longPauseMinMs, CONFIG.longPauseMaxMs);
          log(`lote de ${sinceBatch} feito. pausa longa de ${Math.round(p / 1000)}s...`);
          sinceBatch = 0;
          await sleep(p);
          if (!withinActiveHours()) { log('saiu da janela de horario durante a pausa. encerrando.'); break; }
        } else if (count < sessionTarget) {
          const d = rand(CONFIG.minDelayMs, CONFIG.maxDelayMs);
          log(`esperando ${Math.round(d / 1000)}s ate o proximo...`);
          await sleep(d);
        }
      }

      if (count >= sessionTarget) break;

      // precisa carregar mais: rola o dialog
      if (!acted) emptyScrolls++; else emptyScrolls = 0;
      if (emptyScrolls >= 6) { log('nao apareceu ninguem novo apos varias rolagens. encerrando.'); break; }

      await dialog.evaluate((el) => {
        const scroller = el.querySelector('div[style*="overflow"]') || el;
        scroller.scrollBy(0, 800);
      }).catch(() => {});
      await sleep(rand(1500, 3000));
    }

    log(`\nFim. Nesta sessao: ${count}${DRY ? ' (simulado)' : ''}. Total hoje: ${state.count}/${CONFIG.dailyLimit}.`);
  } catch (err) {
    log('ERRO:', err.message);
    log('Os seletores do Instagram mudam com frequencia. Se o erro for de seletor, me avise que ajusto.');
  } finally {
    await sleep(2000);
    await context.close();
  }
}

run();
