// npm run pixel-clock:e2e-real -- path/to/bohdi-pixel-clock/firmware [--work folder]
//
// Everything real except the board: this site (built, in a browser), the real bridge, the real app
// tester, and the real PixelOS in its simulator behind a pretend file server and serial line
// (firmware/bridge/tests/sim_clock.py). It uses copies in a temp folder, an in-memory database, and
// only 127.0.0.1: never the real clock, ~/.bohdi-clock, .env.local or the real database.
// Needs a Mac with mpy-cross (see the bridge's README). SHOTS=folder saves pictures.
// --work folder: keep the copies there, and use the build that is already in it.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createFakeSupabase } from './fake/supabase.mjs';
import { findFirmware, site } from './paths.mjs';
import { scryptHash } from './scrypt.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--work');
const kept = at >= 0 ? resolve(args.splice(at, 2)[1]) : null;
const firmware = findFirmware(args[0]);
if (kept) mkdirSync(kept, { recursive: true });
const work = realpathSync(kept ?? mkdtempSync(join(tmpdir(), 'clock-e2e-')));
const [mac, drive, home, copy] = ['mac', 'drive', 'home', 'site'].map((d) => join(work, d));
const shots = process.env.SHOTS && resolve(process.env.SHOTS);
if (shots) mkdirSync(shots, { recursive: true });
const DAD = '864209';
const PASSWORD = 'clock-lights';
const KEY = 'pretend-service-key-9f3b';
const started = new Set();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const freePort = () => new Promise((done) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
const [webPort, dbPort, clockPort, controlPort] = [await freePort(), await freePort(), await freePort(), await freePort()];
const WEB = `http://localhost:${webPort}`;

function run(command, list, options = {}) {
  const r = spawnSync(command, list, { encoding: 'utf8', ...options });
  if (r.status !== 0) throw new Error(`${basename(command)} ${list.map((a) => basename(a)).join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
function start(name, command, list, options = {}) {
  const log = createWriteStream(join(work, `${name}.log`), { flags: 'a' });
  const p = spawn(command, list, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  p.stdout.pipe(log);
  p.stderr.pipe(log);
  started.add(p);
  p.gone = new Promise((done) => p.on('exit', () => { started.delete(p); done(); }));
  return p;
}
const stop = async (p, signal = 'SIGTERM') => { p.kill(signal); await p.gone; };

// ---------------------------------------------------------------- copies: the Mac's folder, the clock's disk, this site
console.log(`working in ${work}`);
const SKIP = new Set(['settings.toml', 'lib', '__pycache__', '.git']);
for (const to of [mac, drive]) {
  rmSync(to, { recursive: true, force: true });
  cpSync(firmware, to, { recursive: true, filter: (from) => !SKIP.has(basename(from)) && !basename(from).startsWith('my_') });
}
appendFileSync(join(drive, 'apps/snake.py'), '\n# an older one\n');
rmSync(home, { recursive: true, force: true });
mkdirSync(join(home, '.bohdi-clock/bin'), { recursive: true, mode: 0o700 });
for (const f of readdirSync(join(homedir(), '.bohdi-clock/bin'))) symlinkSync(join(homedir(), '.bohdi-clock/bin', f), join(home, '.bohdi-clock/bin', f));
writeFileSync(join(home, '.bohdi_clock_wifi'), 'secret\n', { mode: 0o600 });
const PY = '/usr/bin/python3';
const pyEnv = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: tmpdir(), PYTHONDONTWRITEBYTECODE: '1' };

// ---------------------------------------------------------------- the pretend clock, and the real wifi_load.py
start('clock', PY, ['-B', join(mac, 'bridge/tests/sim_clock.py'), drive, String(clockPort), String(controlPort)], { env: pyEnv });
const control = async (path, body) => {
  const r = await fetch(`http://127.0.0.1:${controlPort}${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  return path.endsWith('.png') ? Buffer.from(await r.arrayBuffer()) : r.json();
};
const clock = () => control('/state');
const press = (who, keys, ms = 200) => control('/press', { who, keys, ms });
const screen = async (name) => { if (shots) writeFileSync(join(shots, `clock-${name}.png`), await control('/screen.png')); };
const clean = async () => expect((await clock()).mistakes, 'the bridge wrote where or when it must not').toEqual([]);
const until = (what, ok, timeout = 60_000) => expect.poll(what, { timeout, intervals: [100, 300] }).toEqual(ok);
await expect.poll(async () => { try { return (await clock()).app; } catch { return null; } }, { timeout: 30_000 }).toBe('clock');

await control('/loading', { on: true });
run(PY, ['-B', join(mac, 'bridge/tests/run_local.py'), home, String(clockPort), 'load'], { env: pyEnv });
await control('/loading', { on: false });
await until(async () => (await clock()).app, 'clock');
const release = JSON.parse(readFileSync(join(mac, 'release.json'), 'utf8'));
console.log(`the real wifi_load.py made release ${release.version}`);

// ---------------------------------------------------------------- the site, with that release
if (!existsSync(join(copy, '.next/BUILD_ID'))) {
  rmSync(copy, { recursive: true, force: true });
  const not = /^(\.next|\.git|\.env.*|test-results|playwright-report|\.vercel)$/;
  mkdirSync(copy, { recursive: true });
  for (const f of readdirSync(site)) if (!not.test(f)) run('/bin/cp', ['-cR', join(site, f), join(copy, f)]);
}
const buildEnv = { ...process.env, PIXEL_CLOCK_SITE: copy, SUPABASE_URL: `http://127.0.0.1:${dbPort}`, SUPABASE_SERVICE_ROLE_KEY: KEY, SIGNUP_CODE: '', NODE_ENV: 'production' };
console.log(run(process.execPath, [join(copy, 'scripts/pixel-clock/sync.mjs'), mac], { cwd: copy, env: buildEnv }).trim().split('\n')[0]);
const next = join(copy, 'node_modules/next/dist/bin/next');
if (!existsSync(join(copy, '.next/BUILD_ID'))) { console.log('building the site...'); run(process.execPath, [next, 'build'], { cwd: copy, env: buildEnv }); }

const supabase = await createFakeSupabase();
await supabase.sql('INSERT INTO bohdi_app_secrets (key, value) VALUES ($1, $2)', ['bohdi_claim_answer_hash', await scryptHash('applepie')]);
const db = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const answer = await supabase.handle(new Request(`http://db${req.url}`, { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(dbPort, '127.0.0.1');

const startSite = async () => {
  const p = start('site', process.execPath, [next, 'start', '-p', String(webPort), '-H', 'localhost'], { cwd: copy, env: buildEnv });
  await expect.poll(async () => { try { return (await fetch(`${WEB}/pixel-clock`)).status; } catch { return 0; } }, { timeout: 60_000 }).toBe(200);
  return p;
};
let web = await startSite();

// ---- the bridge's own tools make the token and Dad's code
const envFile = join(work, 'pretend.env');
writeFileSync(envFile, `SUPABASE_URL=http://127.0.0.1:${dbPort}\nSUPABASE_SERVICE_ROLE_KEY=${KEY}\n`, { mode: 0o600 });
const tool = (list, input) => new Promise((done, fail) => {      // (not spawnSync: the database lives in this process)
  const p = spawn(PY, ['-B', join(mac, 'bridge/secrets_db.py'), ...list, '--env', envFile], { env: pyEnv });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('exit', (code) => (code ? fail(new Error(out)) : done(out)));
  p.stdin.end(input ?? '');
});
const said = await tool(['device', WEB]) + await tool(['dad-code'], `${DAD}\n${DAD}\n`);
const { token } = JSON.parse(readFileSync(join(home, '.bohdi-clock/config.json'), 'utf8'));
expect(said).not.toContain(token);
expect(said).not.toContain(DAD);
const startBridge = () => start('bridge', PY, ['-B', join(mac, 'bridge/tests/run_local.py'), home, String(clockPort)], { env: pyEnv });
let bridge = startBridge();
await until(async () => (await supabase.sql("SELECT status->>'online' AS on FROM bohdi_clock_devices"))[0].on, 'true', 20_000);

// ---------------------------------------------------------------- the browser: an iPad-sized one
const browser = await chromium.launch();
const heard = [];          // every answer the browser ever got from the API
async function person() {
  const context = await browser.newContext({ baseURL: WEB, viewport: { width: 820, height: 1180 } });
  await context.addInitScript(() => { if (!localStorage.getItem('bohdi-game')) localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 })); });
  const p = await context.newPage();
  p.on('dialog', (dialog) => void dialog.accept());
  p.on('response', (r) => { if (r.url().includes('/api/')) void r.text().then((t) => heard.push(t)).catch(() => {}); });
  return p;
}
const page = await person();
let pictures = 0;
const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, `${String(++pictures).padStart(2, '0')}-${name}.png`), fullPage: true });
};
const button = (name, exact = true) => page.getByRole('button', { name, exact });
const mood = page.getByTestId('clock-mood');
const verdict = page.getByTestId('verdict');
const editor = page.getByTestId('my-app-editor');
const PUT = '3. PUT IT ON MY CLOCK';
const showing = (locator, text, timeout = 30_000) => expect(locator).toContainText(text, { timeout });
const tile = (app) => page.getByTestId(`tile-${app}`);
/** Code into the box, saved. */
const write = async (code) => { await editor.fill(code); await button('SAVE').click(); await expect(page.getByText('Saved ✓')).toBeVisible(); };
const check = async (text) => { await button('2. CHECK IT').click(); await showing(verdict, text, 170_000); };
const install = async (text = "IT'S ON YOUR CLOCK!", timeout = 240_000) => { await button(PUT).click(); await showing(verdict, text, timeout); };
const toMake = async () => { await page.goto('/pixel-clock/make'); await expect(editor).toHaveValue(/class App/); };
const toClock = async () => { await page.goto('/pixel-clock'); await expect(mood).toBeVisible(); };
const post = (p, url, data = {}, headers = {}) => p.request.post(url, { data, headers: { origin: WEB, ...headers } });
const status = async (promise) => (await promise).status();
const job = async (p, kind, payload) => { const r = await post(p, '/api/clock/jobs', { kind, payload }); return { status: r.status(), ...(await r.json()) }; };
const settled = async (id) => {
  let found;
  await expect.poll(async () => { found = (await (await page.request.get(`/api/clock/jobs/${id}`)).json()).job; return ['queued', 'sent', 'running', 'waiting'].includes(found?.state); }, { timeout: 170_000 }).toBe(false);
  return found;
};
const calm = () => supabase.sql("UPDATE bohdi_clock_jobs SET created_at = created_at - INTERVAL '10 minutes'");      // no "that was fast"

let ball = '';
const at_ = Date.now();
async function step(name, what) {
  const from = Date.now();
  try {
    await what();
    await clean();
    console.log(`  ok  ${name} (${((Date.now() - from) / 1000).toFixed(0)} s)`);
  } catch (error) {
    const { serial = '', ...c } = await clock().catch(() => ({}));
    const text = await page.locator('body').innerText().catch(() => '');
    console.error(`FAIL  ${name}\n${error.stack}\npage: ${text.replace(/\s+/g, ' ').slice(0, 2500)}\nclock: ${JSON.stringify(c)}\n${serial.slice(-600)}\nlogs: ${work}`);
    pictures = 98;
    await shot('failed').catch(() => {});
    await end(1);
  }
}
async function end(code) {
  await browser.close().catch(() => {});
  for (const p of [...started]) await stop(p, p === bridge && code ? 'SIGKILL' : 'SIGTERM');
  db.close();
  if (!kept && !code) rmSync(work, { recursive: true, force: true });
  process.exit(code);
}
process.on('SIGINT', () => void end(1));

// ================================================================ Bohdi's day
await step('claims his account', async () => {
  await page.goto('/pixel-clock');
  await page.getByRole('link', { name: 'BOHDI, LOG IN' }).click();
  await page.getByRole('textbox').fill('apple pie');
  await button('CHECK').click();
  await page.getByLabel('USERNAME').fill('bohdi');
  await page.getByLabel('PASSWORD', { exact: true }).fill(PASSWORD);
  await page.getByLabel('CONFIRM PASSWORD').fill(PASSWORD);
  await button('CREATE MY ACCOUNT').click();
  await expect(page).toHaveURL(/\/pixel-clock$/);
});

await step('pairs with the number on the 64 x 64 screen', async () => {
  await button('SHOW THE NUMBER').click();
  await until(async () => (await clock()).card, 'Card');
  let code = '';
  await expect.poll(async () => { code = (await control('/code')).code; return code; }, { timeout: 15_000 }).toMatch(/^\d{6}$/);
  await screen('pair');
  await shot('pairing');
  await page.locator('#pair-code').fill(code);
  await expect(mood).toHaveText('ONLINE', { timeout: 30_000 });
  await press(0, ['A']);
  await until(async () => (await clock()).card, null);
});

await step('changes the volume, the name and the alarm', async () => {
  await button('Volume up').click();
  await showing(page.getByTestId('settings-note'), 'SAVED ON THE CLOCK ✓');
  await page.getByLabel('Name on the clock').fill('bo 9');
  await button('SAVE').click();
  await until(async () => (await clock()).set.name, 'BO 9');
  await page.getByLabel('Alarm time').fill('06:45');
  await until(async () => { const { set } = await clock(); return [set.volume, set.alarm_on, set.alarm_hour, set.alarm_min]; }, [4, true, 6, 45]);
  await shot('dashboard');
});

await step('sends a message', async () => {
  await page.locator('#say').fill('<b>Hi</b> ~ mom!');
  await button('SEND IT').click();
  await expect(page.getByText('Your message is on the clock.')).toBeVisible({ timeout: 20_000 });
  expect((await clock()).words.join(' ')).toContain('MOM!');
  await screen('message');
  await press(0, ['A']);
});

await step('opens a game, and the site sees that somebody plays it', async () => {
  await tile('penalty').getByRole('button', { name: 'OPEN ON CLOCK' }).click();
  await until(async () => (await clock()).app, 'penalty');
  await page.waitForTimeout(1500);
  for (let i = 0; i < 12 && ['', 'title', 'menu', 'pick', 'ready'].includes((await clock()).state); i++) { await press(0, ['A']); await sleep(400); }
  await expect(mood).toHaveText('SOMEBODY IS PLAYING', { timeout: 20_000 });
  console.log(`      (the game's own word for it: "${(await clock()).state}")`);
  await screen('penalty');
  await tile('paint').getByRole('button', { name: 'OPEN ON CLOCK' }).click();
  await showing(tile('paint'), 'middle of a game');
  expect((await clock()).app).toBe('penalty');
  await shot('busy');
  await tile('paint').getByRole('button', { name: 'OPEN ANYWAY' }).click();
  await until(async () => (await clock()).app, 'paint');
  await press(0, ['START', 'SELECT'], 1500);
  await until(async () => ['menu', 'clock'].includes((await clock()).app), true);
});

await step('makes an app, RUN, CHECK, on the clock', async () => {
  await page.goto('/pixel-clock/make');
  await button('NEW APP').click();
  await page.getByRole('radio', { name: /BOUNCING BALL/ }).click();
  await button('MAKE IT').click();
  await expect(editor).toHaveValue(/NAME = "MY BALL"/);
  ball = await editor.inputValue();
  await expect(button('1. RUN')).toBeEnabled({ timeout: 120_000 });
  await button('1. RUN').click();
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('my_my_ball');
  await expect(button(PUT)).toBeDisabled();
  await check('GREEN! IT WORKS');
  await shot('checked');
  await install();
  await shot('on-the-clock');
  const c = await clock();
  expect(c.files).toContain('apps/my_my_ball.py');
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).toBe(ball);
  expect(c.apps).toContainEqual(['my_my_ball', 'MY BALL']);
});

await step("sees it in the clock's own menu, and opens it", async () => {
  if ((await clock()).app === 'clock') await press(0, ['B']);
  await until(async () => (await clock()).app, 'menu');
  for (let i = 0; i < 12 && !(await clock()).words.slice(-12).join(' ').includes('MY BALL'); i++) { await press(0, ['RIGHT']); await sleep(500); }
  await screen('menu');
  expect((await clock()).words.join(' ')).toContain('MY BALL');
  await button('OPEN ON CLOCK').click();
  await until(async () => (await clock()).app, 'my_my_ball');
  await sleep(700);
  await screen('my-ball');
});

await step('changes it and puts it on again', async () => {
  await write(ball.replace('GRAVITY = 60', 'GRAVITY = 20'));
  await expect(page.getByText('An older one is on your clock')).toBeVisible();
  await check('GREEN! IT WORKS');
  await install();
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).toContain('GRAVITY = 20');
  await expect(page.getByText('This app is on your clock ✓')).toBeVisible();
});

await step('takes it off the clock, and puts it on again', async () => {
  await button('REMOVE FROM CLOCK').click();
  await until(async () => (await clock()).files.includes('apps/my_my_ball.py'), false, 120_000);
  await until(async () => (await clock()).apps?.some(([app]) => app === 'my_my_ball'), false);
  await expect(page.getByText('This app is on your clock ✓')).toHaveCount(0, { timeout: 60_000 });
  await calm();
  await check('GREEN! IT WORKS');
  await install();
});

await step('three broken ones: a typo, a crash, a loop that never ends', async () => {
  await calm();
  const before = readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8');
  await write(ball.replace('def start(self, ctx):', 'def start(self, ctx)'));
  await check('FIX THIS');
  await expect(button(PUT)).toBeDisabled();
  await button('SHOW ME LINE', false).click();
  await shot('typo');
  await write(ball.replace('        if inp.hit("A"):', '        if inp.hit("A"):\n            raise ValueError("<img src=x onerror=window.hacked=1>")\n        if inp.hit("A"):'));
  await check('FIX THIS');
  await shot('crash');
  await write(ball.replace('        if inp.hit("B"):', '        while inp.hit("B"):\n            pass\n        if inp.hit("B"):'));
  await check('FIX THIS');
  await shot('endless');
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).toBe(before);
});

const dadApp = () => ball.replace('import random', 'import random\nimport json');
await step("an app that needs Dad: wrong code, right code, and code changed afterwards", async () => {
  await calm();
  await write(dadApp());
  await check("DAD'S CODE NEEDED");
  await button(PUT).click();
  const pad = page.getByRole('dialog', { name: "DAD'S CODE NEEDED" });
  await expect(pad).toContainText('json', { timeout: 120_000 });
  const type = async (code) => { for (const n of code) await pad.getByRole('button', { name: n, exact: true }).click(); await pad.getByRole('button', { name: 'OK, DO IT' }).click(); };
  await type('111111');
  await expect(pad).toContainText("That's not Dad's code");
  await shot('dads-code');
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).not.toContain('json');
  await type(DAD);
  await showing(verdict, "IT'S ON YOUR CLOCK!", 240_000);
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).toBe(dadApp());
  await write(`${dadApp()}\n# changed`);
  await expect(button(PUT)).toBeDisabled();
  await check("DAD'S CODE NEEDED");          // the old "yes" was for the old code
});

await step('tries to get around the check and Dad with the API', async () => {
  await calm();
  const code = `${dadApp()}\n# sneaky`;
  expect((await job(page, 'install', { slug: 'my_ball', title: 'B', code })).status).toBe(409);              // never checked
  const checked = await job(page, 'check', { slug: 'my_ball', code });
  expect((await job(page, 'install', { slug: 'my_ball', title: 'B', code })).status).toBe(409);              // not finished
  expect((await settled(checked.job.id)).state).toBe('needs_dad');
  expect((await job(page, 'install', { slug: 'other', title: 'B', code })).status).toBe(409);                // another app's check
  expect((await job(page, 'install', { slug: 'my_ball', title: 'B', code: `${code}!` })).status).toBe(409);
  await calm();
  const sent = await job(page, 'install', { slug: 'my_ball', title: 'B', code, dad: true, dadApproved: true, dad_approved_hash: 'x', state: 'done' });
  expect(sent.status).toBe(201);
  expect((await settled(sent.job.id)).state).toBe('needs_dad');
  const url = `/api/clock/jobs/${sent.job.id}/approve`;
  for (const c of ['', '1', 864209, null, ['864209'], '000000']) expect([400, 401]).toContain(await status(post(page, url, { code: c })));
  expect(await status(post(page, `/api/clock/jobs/${checked.job.id}/approve`, { code: DAD }))).toBe(409);    // a check can't be approved
  // Someone changes the code inside the waiting job (only the database could): Dad's yes doesn't count for it.
  await supabase.sql("UPDATE bohdi_clock_jobs SET payload = jsonb_set(payload, '{code}', to_jsonb($2::text)) WHERE id = $1", [sent.job.id, `${code}\nprint(1)`]);
  expect(await status(post(page, url, { code: DAD }))).toBe(409);
  // Ten guesses at once: five count, then the pad is locked, also for the right code.
  const guesses = await Promise.all(Array.from({ length: 10 }, (_, i) => status(post(page, url, { code: `10000${i}` }))));
  expect(guesses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
  expect(await status(post(page, url, { code: DAD }))).toBe(429);
  await supabase.sql('UPDATE bohdi_clock_devices SET dad_tries = 0, dad_locked_until = NULL');
  await supabase.sql("UPDATE bohdi_clock_jobs SET state = 'expired' WHERE id = $1", [sent.job.id]);
  expect(await status(post(page, url, { code: DAD }))).toBe(409);
  // The bridge's own door, with a kid's cookie, no token, a wrong token.
  for (const h of [{}, { authorization: 'Bearer x' }, { authorization: `Bearer ${'A'.repeat(43)}` }]) {
    expect(await status(post(page, '/api/clock/bridge/poll', { status: { online: true } }, h))).toBe(401);
    expect(await status(post(page, '/api/clock/bridge/result', { id: sent.job.id, state: 'done', result: {} }, h))).toBe(401);
  }
  // Names that would be other files, other kinds, other settings.
  for (const slug of ['../code', 'a/b', '', 'A', '..', 'x'.repeat(40), 'my ball', 'a\n', null, 7]) expect([400, 409]).toContain((await job(page, 'check', { slug, code: ball })).status);
  for (const [kind, payload] of [['pair', { code: '111111' }], ['format', {}], ['constructor', {}], ['set', { alarm_song: '/x' }], ['set', { __proto__: { x: 1 } }], ['open', { app: '../../code' }], ['say', { text: '' }], ['remove', { slug: '../code' }]]) {
    expect((await job(page, kind, payload)).status, `${kind} ${JSON.stringify(payload)}`).toBe(400);
  }
  expect(await status(post(page, '/api/clock/jobs', { kind: 'open', payload: { app: 'snake' } }, { origin: 'https://evil.example' }))).toBe(403);
  expect(readFileSync(join(drive, 'apps/my_my_ball.py'), 'utf8')).toBe(dadApp());
});

await step('another player and a stranger can do nothing', async () => {
  await calm();
  const [{ id }] = await supabase.sql("SELECT id FROM bohdi_clock_jobs WHERE kind = 'install' ORDER BY created_at DESC LIMIT 1");
  const other = await person();
  await other.goto('/sign-in?next=/pixel-clock');
  await other.getByRole('button', { name: /Create account/ }).click();
  await other.getByLabel('USERNAME').fill('friend');
  await other.getByLabel('PASSWORD').fill('friend-pass');
  await other.getByRole('button', { name: 'CREATE ACCOUNT' }).click();
  await expect(other.getByText('This clock belongs to another player.')).toBeVisible();
  const view = await (await other.request.get('/api/clock')).json();
  expect(view).toMatchObject({ paired: false, jobs: [], status: null, manifest: null });
  const stranger = await person();
  for (const [who, wanted] of [[other, [403, 404, 409]], [stranger, [401]]]) {
    expect(wanted).toContain((await job(who, 'open', { app: 'snake' })).status);
    expect(wanted).toContain(await status(who.request.get(`/api/clock/jobs/${id}`)));
    expect(wanted).toContain(await status(post(who, `/api/clock/jobs/${id}/approve`, { code: DAD })));
    expect(wanted).toContain(await status(post(who, '/api/clock/pair/unpair')));
    expect(wanted).toContain(await status(post(who, '/api/clock/pair/start')));
    expect([...wanted, 400]).toContain(await status(post(who, '/api/clock/pair/confirm', { code: '123456' })));
    expect([...wanted]).toContain(await status(who.request.get('/api/clock/apps/my_ball')));
  }
  await other.context().close();
  await stranger.context().close();
  expect((await (await page.request.get('/api/clock')).json()).paired).toBe(true);
});

await step('the alarm rings 5 minutes later: a new app waits for it', async () => {
  await calm();
  await toMake();
  await write(ball);
  await check('GREEN! IT WORKS');
  await toClock();
  const [h, m] = (await clock()).time;
  const [ah, am] = [(h + Math.floor((m + 5) / 60)) % 24, (m + 5) % 60];
  await page.getByLabel('Alarm time').fill(`${String(ah).padStart(2, '0')}:${String(am).padStart(2, '0')}`);
  await until(async () => (await clock()).set.alarm_min, am);
  await control('/shift', { seconds: 230 });
  expect((await clock()).ringing).toBe(false);
  await toMake();
  await until(async () => (await clock()).ringing, true, 80_000);
  await screen('alarm');
  await expect(button(PUT)).toBeEnabled({ timeout: 20_000 });
  await button(PUT).click();
  await showing(verdict, 'WAITING FOR THE ALARM', 60_000);
  await shot('waits-for-the-alarm');
  await toClock();
  await expect(mood).toHaveText('ALARM IS RINGING!', { timeout: 20_000 });
  await shot('ringing');
  expect((await clock()).ringing).toBe(true);
  await press('big', [19]);
  await until(async () => (await clock()).ringing, false);
  await toMake();
  await showing(verdict, "IT'S ON YOUR CLOCK!", 200_000);
  await toClock();
  await page.getByRole('switch', { name: 'Alarm' }).click();
  await until(async () => (await clock()).set.alarm_on, false);
  await control('/shift', { seconds: 0 });
});

await step("WHAT'S LIVE: every file on the clock is the release", async () => {
  await page.goto('/pixel-clock/live');
  await expect(page.getByTestId('release')).toHaveText(release.version);
  await expect(page.getByTestId('match')).toContainText(`all ${release.files.length} files match`, { timeout: 240_000 });
  await shot('live');
});

await step('the website restarts, then the bridge: nothing is lost', async () => {
  await calm();
  await toMake();
  await write(ball.replace('GRAVITY = 60', 'GRAVITY = 30'));
  await button('2. CHECK IT').click();
  await until(async () => (await supabase.sql("SELECT state FROM bohdi_clock_jobs WHERE kind = 'check' ORDER BY created_at DESC LIMIT 1"))[0].state, 'running', 30_000);
  await stop(web);
  await sleep(5000);
  web = await startSite();
  await showing(verdict, 'GREEN! IT WORKS', 200_000);
  await write(ball.replace('GRAVITY = 60', 'GRAVITY = 31'));
  await button('2. CHECK IT').click();
  await until(async () => (await supabase.sql("SELECT state FROM bohdi_clock_jobs WHERE kind = 'check' ORDER BY created_at DESC LIMIT 1"))[0].state, 'running', 30_000);
  await stop(bridge, 'SIGKILL');
  await supabase.sql("UPDATE bohdi_clock_jobs SET updated_at = NOW() - INTERVAL '6 minutes' WHERE state = 'running'");
  bridge = startBridge();
  await showing(verdict, 'GREEN! IT WORKS', 200_000);
});

await step('the helper stops, and comes back', async () => {
  await toClock();
  await stop(bridge);
  await expect(mood).toHaveText('HELPER IS ASLEEP', { timeout: 180_000 });
  await shot('helper-asleep');
  expect((await job(page, 'open', { app: 'snake' })).status).toBe(409);
  bridge = startBridge();
  await expect(mood).toHaveText('ONLINE', { timeout: 60_000 });
});

await step('the clock is unplugged, also in the middle of an install', async () => {
  await calm();
  await control('/unplug', {});
  await expect(mood).toHaveText('CLOCK IS OFF', { timeout: 90_000 });
  await shot('clock-off');
  await expect(tile('snake').getByRole('button', { name: 'OPEN ON CLOCK' })).toBeDisabled();
  await control('/plug', {});
  await expect(mood).toHaveText('ONLINE', { timeout: 120_000 });
  await toMake();
  await control('/drop', {});
  await expect(button(PUT)).toBeEnabled({ timeout: 30_000 });
  await install('NOT ON THE CLOCK', 400_000);
  await shot('wifi-dropped');
  const c = await clock();
  expect([c.app, c.files.filter((f) => f.startsWith('apps/my_'))]).toEqual(['clock', []]);
});

await step('an app that only freezes on the real clock: the watchdog saves it', async () => {
  await calm();
  // The tester plays on Christmas morning 2026. This app waits for a later day.
  await write(ball.replace('import random', 'import random\nimport time').replace('        if inp.hit("A"):', '        while time.time() > 1798300000:\n            pass\n        if inp.hit("A"):'));
  await check('GREEN! IT WORKS');
  await install();
  const { freezes } = await clock();
  await button('OPEN ON CLOCK').click();
  await until(async () => (await clock()).freezes, freezes + 1, 90_000);
  await until(async () => { const c = await clock(); return [c.app, c.safe]; }, ['clock', true], 40_000);
  await toClock();
  await expect(page.getByText('Your clock froze and started again by itself.')).toBeVisible({ timeout: 90_000 });
  await shot('froze');
  await button('REMOVE FROM CLOCK').click();
  await expect(page.getByText('Not on the clock yet').first()).toBeVisible({ timeout: 120_000 });
  await until(async () => { const c = await clock(); return [c.safe, c.files.some((f) => f.startsWith('apps/my_'))]; }, [false, false]);
});

await step('unpairs', async () => {
  await button('UNPAIR MY CLOCK').click();
  await expect(button('SHOW THE NUMBER')).toBeVisible();
  expect((await job(page, 'open', { app: 'snake' })).status).toBe(403);
});

await step('no secret in any log or answer', async () => {
  const logs = ['site.log', 'bridge.log', 'clock.log'].map((f) => readFileSync(join(work, f), 'utf8')).join('\n') + readFileSync(join(home, '.bohdi-clock/bridge.log'), 'utf8');
  expect(heard.length).toBeGreaterThan(100);
  for (const [where, text] of [['logs', logs], ['answers', heard.join('\n')]]) {
    for (const [what, secret] of [['token', token], ['service key', KEY], ["Dad's code", DAD], ['password', PASSWORD], ['scrypt hash', 'scrypt$'], ['address of the clock', `127.0.0.1:${clockPort}`]]) {
      expect(text.includes(secret), `${what} in the ${where}`).toBe(false);
    }
  }
  expect(readFileSync(join(home, '.bohdi-clock/bridge.log'), 'utf8')).not.toMatch(/Traceback/);
});

console.log(`ALL GOOD in ${((Date.now() - at_) / 60_000).toFixed(1)} minutes${shots ? `, pictures in ${shots}` : ''}`);
await end(0);
