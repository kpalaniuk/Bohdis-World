// Pictures of the Pixel Clock pages with the pretend clock:
//   npm run build && node scripts/pixel-clock/shots.mjs --out folder [--site folder] [--port N] [--name after]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const site = resolve(option('--site', '.'));
const port = Number(option('--port', 3250));
const out = resolve(option('--out', 'shots'));
const name = option('--name', 'now');
const base = `http://localhost:${port}`;
const clock = `http://localhost:${port + 1}`;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'fake-bridge.mjs'), '--built', '--fast', '--port', String(port)], { cwd: site, stdio: 'ignore' });
process.on('exit', () => server.kill('SIGTERM'));
for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await wait(300); }
const browser = await chromium.launch();
const errors = [];

async function open(context, path) {
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/401|404/.test(m.text())) errors.push(`${path}: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errors.push(`${path}: ${String(e).slice(0, 300)}`));
  page.on('dialog', (d) => void d.accept());
  await page.goto(base + path);
  return page;
}
const shot = async (page, what) => {
  await page.waitForTimeout(1500);
  const { width, height } = page.viewportSize();
  await page.screenshot({ path: join(out, `${name}-${what}-${width}x${height}.png`) });
  await page.screenshot({ path: join(out, `${name}-${what}-${width}x${height}-whole.png`), fullPage: true });
  console.log(what, width, 'height', await page.evaluate(() => document.documentElement.scrollHeight), 'too wide', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
};

for (const viewport of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }, { width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true });
  await context.addInitScript(() => { if (!localStorage.getItem('bohdi-game')) localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 })); });
  await fetch(`${clock}/do/reset`, { method: 'POST' });
  let page = await open(context, '/pixel-clock');
  await shot(page, 'landing');
  await page.close();
  const post = async (url, data) => { const r = await context.request.post(base + url, { data }); if (!r.ok()) throw new Error(`${url} ${r.status()} ${await r.text()}`); };
  await post('/api/auth/bohdi/verify', { answer: 'apple pie' });
  await post('/api/auth/bohdi/claim', { username: 'bohdi', password: 'clock-lights' });
  await wait(1200);
  page = await open(context, '/pixel-clock');
  await page.getByRole('button', { name: 'SHOW THE NUMBER' }).waitFor();
  if (viewport.width === 820) await shot(page, 'pairing');
  await post('/api/clock/pair/start', {});
  let code;
  while (!code) { await wait(200); const c = await (await fetch(`${clock}/clock`)).json(); if (c.screen?.kind === 'pair') code = c.screen.text; }
  await post('/api/clock/pair/confirm', { code });
  await page.reload();
  await page.getByTestId('clock-mood').getByText('ONLINE').waitFor();
  await shot(page, 'dashboard');
  if (viewport.width === 820) {
    await page.getByTestId('tile-snake').getByRole('button', { name: 'OPEN ON CLOCK' }).click();
    await page.getByTestId('tile-snake').getByText('IT IS ON NOW').waitFor({ timeout: 20_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'snake-on');
    for (const [act, mood] of [['ring', 'ALARM'], ['quiet', 'ONLINE'], ['unplug', 'OFF'], ['sleep', 'ASLEEP']]) {
      await fetch(`${clock}/do/${act}`, { method: 'POST' });
      await page.getByTestId('clock-mood').getByText(mood).waitFor({ timeout: 100_000 });
      if (act !== 'quiet') await shot(page, act);
    }
  }
  await page.close();
  page = await open(context, '/pixel-clock/play');
  await page.waitForFunction(() => window.__pixelos?.frames > 5, null, { timeout: 60_000 });
  await shot(page, 'play');
  page = await open(context, '/pixel-clock/guide');
  await shot(page, 'guide');
  await context.close();
}
console.log(errors.length ? `ERRORS\n${[...new Set(errors)].join('\n')}` : 'no errors in the console');
await browser.close();
process.exit(0);
