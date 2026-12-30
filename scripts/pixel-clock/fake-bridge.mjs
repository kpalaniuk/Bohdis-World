// npm run pixel-clock:fake-bridge            the whole dashboard with a pretend clock, on this Mac only
// npm run pixel-clock:fake-bridge -- --lan   also for an iPad on the same Wi-Fi
//
// Starts three things: a pretend database (empty, in memory), a pretend clock with its bridge, and the
// site (next dev). It never uses .env.local, the real database or the real clock. Ctrl-C ends all of it.
//   --built   use `next start` (after `next build`), as the Playwright tests do
//   --like-real  the pretend helper asks for work as often as the real one (measure.mjs)
//   --port N  the site's port (default 3220). The pretend clock's own page is on port N + 1.
import { spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { FakeBridge } from './fake/bridge.mjs';
import { createFakeSupabase } from './fake/supabase.mjs';
import { scryptHash } from './scrypt.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const port = Number(args[args.indexOf('--port') + 1]) || 3220;
// The site listens on exactly the address the iPad types: its origin check compares the two.
const addresses = Object.values(networkInterfaces()).flat().filter((n) => n?.family === 'IPv4' && !n.internal).map((n) => n.address);
const lan = flag('--lan') ? addresses.find((a) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a)) ?? addresses[0] : undefined;
const host = lan ?? 'localhost';
const token = randomBytes(32).toString('base64url');
const DAD = '2468';
const ANSWER = 'apple pie';

const supabase = await createFakeSupabase();
async function seed() {
  await supabase.sql("DELETE FROM bohdi_clock_devices");
  await supabase.sql("DELETE FROM bohdi_simple_users");
  await supabase.sql("DELETE FROM bohdi_app_secrets");
  await supabase.sql("DELETE FROM bohdi_claim_attempts");
  await supabase.sql('INSERT INTO bohdi_clock_devices (token_hash) VALUES ($1)', [createHash('sha256').update(token).digest('hex')]);
  await supabase.sql('INSERT INTO bohdi_app_secrets (key, value) VALUES ($1, $2), ($3, $4)',
    ['bohdi_claim_answer_hash', await scryptHash(ANSWER.replace(/[^a-z]/g, '')), 'pixel_clock_dad_code_hash', await scryptHash(DAD)]);
}
await seed();

const bridge = new FakeBridge({ site: `http://${host}:${port}`, token, pace: flag('--fast') ? 150 : 900, likeReal: flag('--like-real'), log: console.log });

const page = () => `<!doctype html><meta name=viewport content="width=device-width"><title>Pretend clock</title>
<style>body{background:#111;color:#eee;font:18px monospace;text-align:center}#s{width:300px;height:300px;margin:20px auto;background:#000;border:12px solid #333;display:flex;flex-direction:column;justify-content:center;gap:12px;font-size:26px;overflow:hidden}b{font-size:52px;color:#ffec27}button{font:inherit;padding:12px;margin:4px;background:#333;color:#fff;border:2px solid #98D8AA}</style>
<h1>THE PRETEND CLOCK</h1><div id=s></div><p id=i></p>
${[['ring', 'ALARM RINGS'], ['quiet', 'ALARM OFF'], ['play', 'SOMEBODY PLAYS SNAKE'], ['home', 'BACK TO THE CLOCK'], ['unplug', 'UNPLUG'], ['plug', 'PLUG IN'], ['sleep', 'HELPER ASLEEP'], ['wake', 'HELPER AWAKE']].map(([k, t]) => `<button onclick="fetch('/do/${k}',{method:'POST'})">${t}</button>`).join('')}
<script>const E=t=>{const d=document.createElement('div');d.textContent=t;return d.innerHTML};setInterval(async()=>{const c=await(await fetch('/clock')).json();s.innerHTML=!c.online?'':c.ringing?'<b>WAKE UP!</b>':c.screen?(c.screen.kind=='pair'?'PAIR<b>'+E(c.screen.text)+'</b>':E(c.screen.text)):c.app=='clock'?'<b>7:48</b>'+E(c.set.name):E(c.app.toUpperCase());i.textContent=c.awake?'':'(the helper is asleep)'},700)</script>`;

const ACTIONS = {
  ring: () => Object.assign(bridge.clock, { ringing: true, app: 'clock', state: '' }),
  quiet: () => Object.assign(bridge.clock, { ringing: false, snoozing: false }),
  play: () => Object.assign(bridge.clock, { app: 'snake', state: 'play' }),
  home: () => { Object.assign(bridge.clock, { app: 'clock', state: '' }); bridge.screen = null; },
  unplug: () => { bridge.clock.online = false; },
  plug: () => { bridge.clock.online = true; },
  sleep: async () => { bridge.awake = false; await supabase.sql("UPDATE bohdi_clock_devices SET last_seen_at = NOW() - INTERVAL '5 minutes'"); },
  wake: () => { bridge.awake = true; },
  // Nobody looked for a while, and the helper just started its 15 seconds of waiting.
  slow: async () => { await supabase.sql('UPDATE bohdi_clock_devices SET active_at = NULL'); bridge.until = Date.now() + 15_000; },
  now: () => { bridge.until = 0; },
  reset: async () => { await seed(); bridge.reset(); bridge.until = 0; },
};

// The database is only for the site on this Mac: always 127.0.0.1, never the Wi-Fi.
const dbServer = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const answer = await supabase.handle(new Request(`http://db${req.url}`, {
    method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), body: chunks.length ? Buffer.concat(chunks) : undefined,
  }));
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(port + 2, '127.0.0.1');

const clockServer = createServer(async (req, res) => {
  const action = req.method === 'POST' && ACTIONS[req.url.slice(4)];
  if (action) { await action(); res.end('ok'); return; }
  const wantsJson = req.url === '/clock';
  res.writeHead(200, { 'content-type': wantsJson ? 'application/json' : 'text/html; charset=utf-8' });
  res.end(wantsJson ? JSON.stringify({ ...bridge.status(), awake: bridge.awake, screen: bridge.screen }) : page());
}).listen(port + 1, lan ?? '127.0.0.1');

const next = spawn(process.execPath, [join(resolve(process.cwd()), 'node_modules/next/dist/bin/next'), flag('--built') ? 'start' : 'dev', '-p', String(port), '-H', host], {
  stdio: 'inherit',
  env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${port + 2}`, SUPABASE_SERVICE_ROLE_KEY: 'pretend', SIGNUP_CODE: '', ...(lan ? { DEMO_HOST: lan } : {}) },
});
const stop = () => { bridge.stop(); next.kill(); dbServer.close(); clockServer.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
next.on('exit', stop);
void bridge.start();

console.log(`
  THE SITE             http://${host}:${port}/pixel-clock
  THE PRETEND CLOCK    http://${host}:${port + 1}   (watch its screen, ring the alarm, pull the plug)
  Secret question      ${ANSWER}
  Dad's code           ${DAD}
`);
