// How fast is the Pixel Clock section on a slow iPad? Measures a production build with the pretend clock.
//
//   npm run build && node scripts/pixel-clock/measure.mjs [--site folder] [--port N] [--runs 3] [--only home,play] [--out file.json]
//
// Chromium, 820x1180, CPU 4x slower, Wi-Fi 8 Mbit/s down, 2 Mbit/s up, 60 ms delay. Every run starts with an empty
// cache; "again" is the same page opened a second time. The median of the runs counts. Bytes = what came over
// the network, headers included. "Usable" = you see the thing AND it does something when you tap it.
// The pretend clock's helper asks for work as often as the real one: after `next` seconds.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const site = resolve(option('--site', '.'));
const port = Number(option('--port', 3240));
const runs = Number(option('--runs', 3));
const only = option('--only', '').split(',').filter(Boolean);
const out = option('--out', '');
const here = dirname(fileURLToPath(import.meta.url));
const base = `http://localhost:${port}`;
const clock = `http://localhost:${port + 1}`;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const median = (all) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)];

const server = spawn(process.execPath, [join(here, 'fake-bridge.mjs'), '--built', '--fast', '--like-real', '--port', String(port)], { cwd: site, stdio: 'ignore' });
const stop = () => server.kill('SIGTERM');
process.on('exit', stop);
for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await wait(300); }

const browser = await chromium.launch();
const results = {};
const add = (name, value) => { (results[name] ??= []).push(value); if (!name.startsWith('x')) console.error(`  ${name}: ${value}`); };
const want = (name) => !only.length || only.includes(name);

/** Visible, and it is a link or React listens to it. */
const usable = (selector) => {
  const el = [...document.querySelectorAll(selector)].find((e) => !e.disabled && e.getClientRects().length);
  return Boolean(el && getComputedStyle(el).visibility === 'visible' && (el.href || Object.keys(el).some((key) => key.startsWith('__reactProps'))));
};
const running = () => window.__pixelos?.ready === true && window.__pixelos.frames > 0;

async function open(context, slow = true) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const net = { bytes: 0, last: Date.now(), open: new Set(), byUrl: new Map() };
  const urls = new Map();
  await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', (e) => { urls.set(e.requestId, e.request.url); net.open.add(e.requestId); net.last = Date.now(); });
  cdp.on('Network.loadingFinished', (e) => { net.bytes += e.encodedDataLength; net.byUrl.set(urls.get(e.requestId), e.encodedDataLength); net.open.delete(e.requestId); net.last = Date.now(); });
  cdp.on('Network.loadingFailed', (e) => { net.open.delete(e.requestId); });
  if (slow) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1e6, uploadThroughput: 25e4 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  page.on('dialog', (d) => void d.accept());
  return { page, net, cdp };
}

async function newContext(signedIn) {
  const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true });
  await context.addInitScript(() => {
    if (!localStorage.getItem('bohdi-game')) localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 }));
    window.__cls = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  if (signedIn) {
    await fetch(`${clock}/do/reset`, { method: 'POST' });
    const post = async (url, data) => { const r = await context.request.post(base + url, { data }); if (!r.ok()) throw new Error(`${url} ${r.status()} ${await r.text()}`); };
    await post('/api/auth/bohdi/verify', { answer: 'apple pie' });
    await post('/api/auth/bohdi/claim', { username: 'bohdi', password: 'clock-lights' });
    await wait(600);
    await post('/api/clock/pair/start', {});
    await fetch(`${clock}/do/now`, { method: 'POST' });
    let code;
    while (!code) { await wait(200); const c = await (await fetch(`${clock}/clock`)).json(); if (c.screen?.kind === 'pair') code = c.screen.text; }
    await post('/api/clock/pair/confirm', { code });
    await wait(2500);
  }
  return context;
}

async function visit(context, name, path, ready, arg) {
  const { page, net, cdp } = await open(context);
  const start = Date.now();
  await page.goto(base + path, { waitUntil: 'commit' });
  await page.waitForFunction(ready, arg, { timeout: 180_000, polling: 50 });
  add(`${name}: usable, ms`, Date.now() - start);
  add(`${name}: KB until usable`, Math.round(net.bytes / 1000));
  add(`${name}: first picture, ms`, Math.round(await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0)));
  return { page, net, cdp };
}
/** Everything that still comes without touching the page (the dashboard's own questions keep coming). */
const settle = async (net, ms = 1200) => { const start = Date.now(); while ((net.open.size || Date.now() - net.last < ms) && Date.now() - start < 12_000) await wait(100); };

const PAGES = [
  ['home', false, '/pixel-clock', usable, 'a[href*="bohdi=1"]'],
  ['dashboard', true, '/pixel-clock', usable, '[data-testid="tile-snake"] button'],
  ['guide', false, '/pixel-clock/guide', usable, 'input[type=search]'],
  ['play', false, '/pixel-clock/play', running, null],
  ['make', false, '/pixel-clock/make', () => [...document.querySelectorAll('button')].some((b) => /RUN/.test(b.textContent) && !b.disabled), null],
];

for (let run = 0; run < runs; run++) {
  for (const [name, signedIn, path, ready, arg] of PAGES) {
    if (!want(name)) continue;
    const context = await newContext(signedIn);
    const first = await visit(context, name, path, ready, arg);
    await settle(first.net);
    add(`${name}: KB in all`, Math.round(first.net.bytes / 1000));
    add(`${name}: layout shift`, Number((await first.page.evaluate(() => window.__cls)).toFixed(3)));
    if (run === 0) console.error(name, [...first.net.byUrl].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([u, b]) => `${Math.round(b / 1000)} ${u?.replace(base, '').slice(0, 90)}`));
    if (name === 'dashboard') add('dashboard: page height, px', await first.page.evaluate(() => document.querySelector('main').getBoundingClientRect().height | 0));
    await first.page.close();
    const again = await visit(context, `${name} again`, path, ready, arg);
    await settle(again.net);
    await again.page.close();
    await context.close();
  }

  if (want('frames')) {
    for (const app of ['snake', 'clock', 'synth']) {
      const context = await newContext(false);
      const { page, cdp } = await visit(context, 'x', `/pixel-clock/play?app=${app}`, running, null);
      await wait(1500);
      await cdp.send('Performance.enable');
      const work = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
      const [worked, since] = [await work(), Date.now()];
      const f = await page.evaluate(async (game) => {
        const frames = () => window.__pixelos.frames;
        const press = (code, ms) => new Promise((r) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); setTimeout(() => { window.dispatchEvent(new KeyboardEvent('keyup', { code })); setTimeout(r, 120); }, ms); });
        if (game !== 'clock') { await press('KeyG', 120); await press('KeyG', 120); }
        const from = frames(); const t = performance.now();
        const keys = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
        for (let i = 0; performance.now() - t < 5000; i++) { if (game === 'clock') await new Promise((r) => setTimeout(r, 200)); else await press(keys[i % 4], 100); }
        return (frames() - from) / ((performance.now() - t) / 1000);
      }, app);
      add(`frames/s ${app}`, Number(f.toFixed(1)));
      add(`how busy the browser is with ${app}, %`, Math.round(((await work()) - worked) * 100_000 / (Date.now() - since)));
      await context.close();
    }
    for (const key of Object.keys(results)) if (key.startsWith('x: ')) delete results[key];
  }

  if (want('hop')) {          // the usual way: his dashboard first, then PLAY
    const context = await newContext(true);
    const { page } = await open(context);
    await page.goto(`${base}/pixel-clock`);
    await page.waitForFunction(usable, '[data-testid="tile-snake"] button', { timeout: 60_000 });
    await wait(12_000);
    const start = Date.now();
    await page.locator('nav[aria-label="Pixel Clock"] a', { hasText: 'PLAY' }).first().click();
    await page.waitForFunction(running, null, { timeout: 120_000, polling: 50 });
    add('dashboard (12 s) then PLAY: game runs, ms', Date.now() - start);
    await context.close();
  }

  if (want('tap')) {
    const context = await newContext(true);
    const { page } = await open(context);
    await page.goto(`${base}/pixel-clock`);
    await page.waitForFunction(usable, '[data-testid="tile-snake"] button', { timeout: 60_000 });
    await wait(4000);
    /** From the finger to the first changed picture. */
    const tap = (selector, text) => page.evaluate(async ([css, word]) => {
      const el = [...document.querySelectorAll(css)].find((e) => !word || e.textContent.trim() === word || e.getAttribute('aria-label') === word);
      el.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 400));
      const t = performance.now();
      let done;
      const changed = new Promise((r) => { done = r; });
      const look = new MutationObserver(() => done());
      look.observe(el.closest('section, dialog, [data-sheet]') ?? el.parentElement, { subtree: true, childList: true, characterData: true, attributes: true });
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      el.click();
      await changed;
      look.disconnect();
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      return performance.now() - t;
    }, [selector, text]);
    const until = async (ok) => { const t = Date.now(); while (!ok(await (await fetch(`${clock}/clock`)).json())) { if (Date.now() - t > 30_000) throw new Error('the clock never did it'); await wait(20); } return Date.now(); };

    for (let i = 0; i < 3; i++) {
      for (const app of ['snake', 'paint']) {
        await page.waitForFunction((a) => { const b = document.querySelector(`[data-testid="tile-${a}"] button`); return !b.disabled && /OPEN/.test(b.textContent); }, app, { timeout: 30_000 });
        const at = Date.now();
        const seen = tap(`[data-testid="tile-${app}"] button`, null);
        const did = await until((c) => c.app === app);
        add('tap OPEN: something changes, ms', Math.round(await seen));
        add('tap OPEN: on the clock, ms', did - at - 400);
        await page.waitForFunction((a) => /open on the clock|ON NOW/i.test(document.querySelector(`[data-testid="tile-${a}"]`).textContent), app, { timeout: 30_000, polling: 30 });
        add('tap OPEN: the page says so, ms', Date.now() - at - 400);
        await wait(700 + 370 * i);
      }
      const before = (await (await fetch(`${clock}/clock`)).json()).set.brightness;
      const which = before > 2 ? 'Brightness down' : 'Brightness up';
      const at = Date.now();
      const seen = tap('button', which);
      const did = await until((c) => c.set.brightness !== before);
      add('tap a setting: something changes, ms', Math.round(await seen));
      add('tap a setting: on the clock, ms', did - at - 400);
      await page.waitForFunction(() => /SAVED/.test(document.querySelector('[data-testid="settings-note"]').textContent), null, { timeout: 30_000, polling: 30 });
      add('tap a setting: the page says SAVED, ms', Date.now() - at - 400);
      await wait(800 + 430 * i);
    }
    await context.close();
  }

  if (want('wake')) {          // the helper is in its slow rhythm; he opens the page and taps at once
    const context = await newContext(true);
    await fetch(`${clock}/do/slow`, { method: 'POST' });
    await wait(1000 + run * 2500);
    const { page } = await open(context);
    const start = Date.now();
    await page.goto(`${base}/pixel-clock`);
    await page.waitForFunction(usable, '[data-testid="tile-snake"] button', { timeout: 60_000, polling: 50 });
    await page.evaluate(() => document.querySelector('[data-testid="tile-snake"] button').click());
    while ((await (await fetch(`${clock}/clock`)).json()).app !== 'snake') await wait(50);
    add('page opened, helper dozing, OPEN tapped at once: on the clock, ms', Date.now() - start);
    await context.close();
  }
}

const table = Object.fromEntries(Object.entries(results).map(([name, all]) => [name, { median: median(all), all }]));
if (out) writeFileSync(out, JSON.stringify(table, null, 1));
for (const [name, { median: m, all }] of Object.entries(table)) console.log(`${String(m).padStart(8)}  ${name}   (${all.join(', ')})`);
await browser.close();
stop();
process.exit(0);
