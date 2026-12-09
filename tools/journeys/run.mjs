#!/usr/bin/env node
/**
 * Runs the journeys (tools/journeys/journeys.mjs): builds the app, starts the real Worker on a
 * sqlite database, makes an account with a learner's worth of progress, and drives a browser.
 * Prints a line per check and exits non-zero if any failed, so it can gate a merge.
 *
 * See tools/journeys/README.md for what it needs and how to run it.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { journeys } from './journeys.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const WORK = join(tmpdir(), 'fintermship-journeys');
const PORT = Number(process.env.PORT || 8788);
const BASE = `http://localhost:${PORT}`;
const PASSWORD = process.env.JOURNEY_PASSWORD || 'correct-horse-9';
const only = process.argv.slice(2).filter((a) => !a.startsWith('-')).join(' ').toLowerCase();

const sh = (cmd, args, opts = {}) =>
  new Promise((ok, bad) => {
    const p = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
    p.on('exit', (code) => (code === 0 ? ok() : bad(new Error(`${cmd} ${args.join(' ')} exited ${code}`))));
  });

/** Playwright and the browser come from the machine, not from this repo's dependencies. */
function playwright() {
  const require = createRequire(import.meta.url);
  for (const from of [join(ROOT, 'node_modules'), '/opt/node-tools/node_modules', process.env.PLAYWRIGHT_PATH].filter(Boolean)) {
    try {
      return require(require.resolve('playwright', { paths: [from] }));
    } catch {
      // Try the next place.
    }
  }
  throw new Error('Playwright is not installed here. See tools/journeys/README.md.');
}

async function main() {
  mkdirSync(WORK, { recursive: true });
  const db = join(WORK, 'journeys.db');
  for (const f of [db, `${db}-wal`, `${db}-shm`]) rmSync(f, { force: true });

  if (process.env.SKIP_BUILD) console.log('using the dist already built (SKIP_BUILD)…');
  else {
    console.log('building the app…');
    await sh('npm', ['run', 'build']);
  }
  console.log('bundling the Worker and the seed…');
  for (const name of ['server', 'seed']) {
    await sh(join(ROOT, 'node_modules/.bin/esbuild'), [
      join(ROOT, `tools/journeys/${name}.ts`),
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--log-level=warning',
      '--external:node:sqlite',
      '--loader:.json=json',
      '--define:import.meta.env.DEV=false',
      `--outfile=${join(WORK, `${name}.mjs`)}`,
    ]);
  }

  const server = spawn(process.execPath, [join(WORK, 'server.mjs')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DBFILE: db, APP_ROOT: ROOT }, stdio: ['ignore', 'pipe', 'pipe'] });
  const stop = () => server.kill();
  process.on('exit', stop);
  await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(new Error('the server did not start')), 20000);
    server.stdout.on('data', (d) => String(d).includes('listening') && (clearTimeout(t), ok()));
    server.on('exit', (c) => bad(new Error(`the server exited ${c}`)));
  });

  // An account with a learner's worth of progress, made through the Worker's own routes.
  const head = { 'content-type': 'application/json', origin: BASE };
  const up = await fetch(`${BASE}/api/signup`, { method: 'POST', headers: head, body: JSON.stringify({ email: 'owner@example.test', password: PASSWORD }) });
  if (!up.ok) throw new Error(`could not make the account: ${up.status} ${await up.text()}`);
  const cookie = (up.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const { seeded } = await import(pathToFileURL(join(WORK, 'seed.mjs')).href);
  const progress = seeded();
  const put = await fetch(`${BASE}/api/progress`, { method: 'PUT', headers: { ...head, cookie }, body: JSON.stringify({ progress }) });
  if (!put.ok) throw new Error(`could not seed progress: ${put.status}`);
  console.log(`seeded ${Object.keys(progress.terms).length} terms\n`);

  const { chromium } = playwright();
  const browsers = [];
  const open = async (opts = {}) => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
    browsers.push(browser);
    const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.addInitScript(watchSource);
    await signInHere(page);
    return { browser, context, page, errors };
  };
  const slow = async (page, latency) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: 4_000_000 / 8, uploadThroughput: 2_000_000 / 8 });
  };

  let failed = 0;
  let passed = 0;
  for (const j of journeys({ base: BASE, open, slow })) {
    if (only && !j.name.toLowerCase().includes(only)) continue;
    console.log(`— ${j.name}`);
    const check = (what, ok, detail = '') => {
      if (ok) passed++;
      else failed++;
      console.log(`   ${ok ? 'ok  ' : 'FAIL'} ${what}${detail && !ok ? `  (${detail})` : detail ? `  (${detail})` : ''}`);
    };
    try {
      await j.run(check);
    } catch (e) {
      failed++;
      console.log(`   FAIL the journey threw: ${e.message}`);
    }
    for (const b of browsers.splice(0)) await b.close().catch(() => undefined);
  }
  console.log(`\n${passed} ok, ${failed} failed`);
  server.kill();
  process.exit(failed ? 1 : 0);
}

// Kept here rather than in journeys.mjs so the page gets one copy of it.
const watchSource = `(${function () {
  window.__fetches = [];
  const f = window.fetch;
  window.fetch = async (...a) => {
    const url = String(a[0]?.url || a[0]);
    const t = performance.now();
    try {
      return await f(...a);
    } finally {
      window.__fetches.push({ url: url.replace(location.origin, ''), ms: Math.round(performance.now() - t) });
    }
  };
  window.__tap = null;
  window.__felt = null;
  document.addEventListener('click', () => { window.__tap = performance.now(); window.__felt = null; window.__fetches = []; }, true);
  const watch = () => new MutationObserver(() => {
    if (window.__tap !== null && window.__felt === null) window.__felt = Math.round(performance.now() - window.__tap);
  }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch);
}})()`;

async function signInHere(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type=email]', 'owner@example.test');
  await page.fill('input[type=password]', PASSWORD);
  await page.getByRole('button', { name: /sign in|continue/i }).first().click();
  await page.waitForLoadState('networkidle');
  await new Promise((r) => setTimeout(r, 1500));
}

main().catch((e) => {
  console.error(`\n${e.message}`);
  process.exit(1);
});
