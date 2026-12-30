// A pretend bridge with a pretend clock, for tests and the family demo. It speaks the real contract
// (POST /api/clock/bridge/poll and /result), but its CHECK is only a small one: it never runs the code.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const publicDir = join(resolve(process.cwd()), 'public/pixelos');
const sha = (text) => createHash('sha256').update(text).digest('hex');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const APPS = [['clock', 'CLOCK'], ['math_climb', 'MATH CLIMB'], ['math_race', 'MATH RACE'], ['snake', 'SNAKE'], ['penalty', 'PENALTY'], ['paint', 'PIXEL PAINT'], ['synth', 'SYNTH'], ['settings', 'SETTINGS']];

const EASY = ['math', 'random', 'time', 'gc', 'pixelos.gfx', 'pixelos.font', 'pixelos.ui', 'pixelos.mathq'];
const NEVER = /^(storage|microcontroller|nvm|supervisor|board|busio|digitalio|wifi|socketpool)\b/;

/** ok | dad | no, like rule 4 of the contract. */
function look(code) {
  const lines = code.split('\n');
  for (const [i, line] of lines.entries()) {
    const imported = line.match(/^\s*(?:import|from)\s+([\w.]+)/)?.[1];
    if ((imported && NEVER.test(imported)) || /\b(exec|eval|compile|__import__)\s*\(/.test(line)) return { verdict: 'no', line: i + 1, why: `Line ${i + 1} uses ${imported ?? 'something'} that could break the clock. Take it out.` };
  }
  for (const [i, line] of lines.entries()) {
    const imported = line.match(/^\s*(?:import|from)\s+([\w.]+)/)?.[1];
    if (imported && !EASY.includes(imported)) return { verdict: 'dad', line: i + 1, why: `Your app uses "${imported}" (line ${i + 1}). That can change files or parts of the clock.` };
    if (/ctx\.(hw|alarm|store|settings)\b/.test(line)) return { verdict: 'dad', line: i + 1, why: `Your app uses ${line.match(/ctx\.\w+/)[0]} (line ${i + 1}). That can change the alarm or the parts of the clock.` };
  }
  return { verdict: 'ok' };
}

function parse(code) {
  const run = spawnSync('python3', ['-I', '-c', 'import ast,json,sys\ntry:\n ast.parse(sys.stdin.read()); print("{}")\nexcept SyntaxError as e:\n print(json.dumps({"line": e.lineno, "why": e.msg}))'], { input: code, encoding: 'utf8', timeout: 10_000 });
  try { return JSON.parse(run.stdout || '{}'); } catch { return {}; }
}

export class FakeBridge {
  /** likeReal: ask the site again after `next` seconds, as the real bridge does. */
  constructor({ site, token, pace = 700, likeReal = false, log = () => {} }) {
    Object.assign(this, { site, token, pace, likeReal, log });
    this.running = false;
    this.reset();
  }

  /** What the clock looks like at the start. */
  reset() {
    this.awake = true;
    this.screen = null;
    this.mine = new Map();
    this.held = new Map();
    this.clock = {
      online: true, app: 'clock', state: '', ringing: false, snoozing: false, pads: [1, 1], up: 5400, mem: 1_890_000,
      set: { brightness: 4, night_mode: true, alarm_on: true, alarm_hour: 7, alarm_min: 30, volume: 3, hour12: true, name: 'BOHDI', digit_color: 0x0060ff, name_color: 0xffa300 },
      high: { snake: { score: 23 }, math_climb: { score: 1840, level: 7 }, penalty: { wins: 4 } },
    };
  }

  status() {
    const apps = [...APPS, ...[...this.mine].map(([slug, app]) => [`my_${slug}`, app.title.toUpperCase()])];
    return { ...this.clock, busy: this.clock.state === 'play', v: this.manifest().release, apps };
  }

  manifest() {
    const at = join(publicDir, 'release.json');
    const release = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : { version: '', releasedAt: '', files: [] };
    return {
      release: release.version, releasedAt: release.releasedAt, checkedAt: new Date().toISOString(),
      files: release.files.map((file) => ({ ...file, ok: true })),
      myApps: [...this.mine].map(([slug, app]) => ({ slug, sha256: sha(app.code) })),
    };
  }

  async post(path, body) {
    const response = await fetch(`${this.site}/api/clock/bridge/${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${this.token}` }, body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }

  async start() {
    this.running = true;
    while (this.running) {
      let wait = 1000;
      if (this.awake) {
        try {
          const { jobs, next } = await this.post('poll', { status: this.status(), manifest: this.manifest() });
          for (const job of jobs) await this.work(job);
          if (jobs.length) wait = 50;
          if (this.likeReal) { await this.doze(next); continue; }
        } catch (error) {
          if (this.running) this.log(`bridge: ${error.message}`);
          wait = 2000;
        }
      }
      await sleep(Math.min(wait, this.pace * 2));
    }
  }

  stop() { this.running = false; }

  async doze(seconds) {
    this.until = Date.now() + seconds * 1000;
    while (this.running && Date.now() < this.until) await sleep(25);
  }

  tell(job, state, message = '', extra = {}) { return this.post('result', { id: job.id, state, result: { message, checks: [], ...extra } }); }

  async work(job) {
    const { kind, payload } = job;
    this.log(`clock: ${kind} ${payload.slug ?? payload.app ?? ''}`);
    const { clock } = this;
    if (kind === 'pair') {
      this.screen = { kind: 'pair', text: payload.code };
      return this.tell(job, 'done');
    }
    if (kind === 'check' || kind === 'install') return this.code(job);
    if (kind === 'remove') {
      if (this.mustWait()) return this.tell(job, 'waiting', 'The alarm is busy. Your app comes off right after.');
      await this.tell(job, 'running', 'Taking it off...');
      await sleep(this.pace);
      this.mine.delete(payload.slug);
      return this.tell(job, 'done', 'It is off the clock.');
    }
    if (kind === 'set') {
      Object.assign(clock.set, payload);
      return this.tell(job, 'done', 'Saved on the clock.');
    }
    if (clock.ringing) return this.tell(job, 'failed', 'The alarm is ringing!');
    if (kind === 'say') {
      this.screen = { kind: 'say', text: payload.text };
      return this.tell(job, 'done', 'Your message is on the clock.');
    }
    if (clock.snoozing) return this.tell(job, 'failed', 'The alarm is snoozing.');
    if (clock.state === 'play' && !payload.force) return this.tell(job, 'failed', 'Somebody is in the middle of a game.');
    Object.assign(clock, { app: payload.app, state: ['clock', 'settings'].includes(payload.app) ? '' : 'title' });
    this.screen = null;
    return this.tell(job, 'done', 'It is open on the clock.');
  }

  mustWait() { return this.clock.ringing || this.clock.snoozing; }

  async code(job) {
    const { slug, title, code } = job.payload;
    const checks = [];
    const step = async (name, ok, info = '') => {
      checks.push({ name, ok: null, info: '' });
      await this.tell(job, 'running', name, { checks });
      await sleep(this.pace);
      checks[checks.length - 1] = { name, ok, info };
    };
    const stop = (message, line) => this.tell(job, 'failed', message, { line, checks });

    await step('NOT TOO BIG', code.length <= 30_000, `${code.length.toLocaleString('en-US')} characters`);
    const wrong = parse(code);
    await step('PYTHON CAN READ IT', !wrong.line, wrong.why ?? '');
    if (wrong.line) return stop(`Python doesn't understand line ${wrong.line}: ${wrong.why}`, wrong.line);
    const found = look(code);
    await step('SAFE FOR THE CLOCK', found.verdict === 'dad' ? null : found.verdict === 'ok', found.why ?? '');
    if (found.verdict === 'no') return stop(found.why, found.line);
    await step('A ROBOT PLAYED IT', true, 'pretend: 60 seconds, no crash');
    if (found.verdict === 'dad' && !(job.kind === 'install' && job.dadApproved)) return this.tell(job, 'needs_dad', found.why, { line: found.line, checks });
    if (job.kind === 'check') return this.tell(job, 'done', 'Everything works!', { checks });
    if (this.mustWait()) return this.tell(job, 'waiting', 'The alarm is busy. Your app goes on right after.', { checks });
    await step('SENT TO THE CLOCK', true);
    this.mine.set(slug, { title, code });
    await step('THE CLOCK STARTED AGAIN', true);
    Object.assign(this.clock, { app: 'clock', state: '' });
    return this.tell(job, 'done', `${title.toUpperCase()} is on your clock!`, { checks });
  }
}
