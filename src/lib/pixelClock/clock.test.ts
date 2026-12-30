import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/nextPath';
import { cleanCode, cleanStatus, moodOf, sayText, slugFor, validSlug, verdictFor, type ClockJob, type ClockView } from './clock';
import { personalize } from './useApps';

describe('names', () => {
  it('makes file names the contract allows', () => {
    expect(slugFor('MY BALL')).toBe('my_ball');
    expect(slugFor('MY BALL', ['my_ball', 'my_ball_2'])).toBe('my_ball_3');
    for (const title of ['123', '!!!', 'A VERY LONG NAME INDEED', '9 LIVES', 'ÄÖ']) {
      expect(validSlug(slugFor(title)), title).toBe(true);
      expect(validSlug(slugFor(title, [slugFor(title)])), title).toBe(true);
    }
  });
  it('gives a starter its own name and high score', () => {
    const code = personalize('class App:\n    NAME = "BALL"\n    x = ctx.high("my_app")\n', 'my_ball', 'My Ball');
    expect(code).toBe('class App:\n    NAME = "MY BALL"\n    x = ctx.high("my_my_ball")\n');
  });
});

describe('what goes to the clock', () => {
  it('cleans messages and code', () => {
    expect(sayText('it’s late… go')).toBe("IT'S LATE GO");
    expect(sayText('x'.repeat(99))).toHaveLength(60);
    expect(cleanCode('a\r\nb\rc')).toBe('a\nb\nc');
    expect(cleanCode(' \n')).toBeNull();
    expect(cleanCode('ok 🙂')).toBe('ok 🙂');
  });
  it('only goes back to our own pages after a login', () => {
    expect(safeNext('/pixel-clock/make?app=ball')).toBe('/pixel-clock/make?app=ball');
    for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/ok\n//evil']) expect(safeNext(bad)).toBe('/');
  });
});

describe('verdictFor', () => {
  const job = (state: ClockJob['state'], codeHash: string): ClockJob => ({ id: state + codeHash, kind: 'check', state, slug: 'ball', codeHash, result: null, createdAt: '', updatedAt: '' });
  it('is only about exactly this code', () => {
    const jobs = [job('done', 'a'), job('failed', 'b'), job('needs_dad', 'c'), job('running', 'd')];
    expect(['a', 'b', 'c', 'd', 'e', null].map((hash) => verdictFor(jobs, 'ball', hash).verdict)).toEqual(['ok', 'no', 'dad', 'working', 'none', 'none']);
    expect(verdictFor(jobs, 'other', 'a').verdict).toBe('none');
  });
});

describe('moodOf', () => {
  const status = { online: true, ringing: false, snoozing: false, state: '' };
  const view = (bridgeOnline: boolean, more = {}) => ({ bridgeOnline, status: { ...status, ...more } }) as unknown as ClockView;
  it('names the worst problem first', () => {
    expect(moodOf(view(false, { ringing: true }))).toBe('bridge-off');
    expect(moodOf(view(true, { online: false, ringing: true }))).toBe('clock-off');
    expect(moodOf(view(true, { ringing: true }))).toBe('ringing');
    expect(moodOf(view(true, { busy: true, state: 'aim' }))).toBe('playing');          // every game has its own words for it
    expect(cleanStatus({ busy: true, state: 'aim' })).toMatchObject({ busy: true, safe: false });
    expect(cleanStatus({ state: 'play' })).toMatchObject({ busy: true });               // a clock from before `busy`
    expect(moodOf(view(true))).toBe('ok');
  });
});

describe('starter apps', () => {
  it('run in the real PixelOS for a minute of random buttons without a crash', () => {
    const run = spawnSync('python3', ['scripts/pixel-clock/try_starters.py'], { encoding: 'utf8' });
    expect(run.status, run.stdout + run.stderr).toBe(0);
  }, 60_000);
});

describe('pixel-clock:sync and release.json', () => {
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pixel-sync-'));
    mkdirSync(join(dir, 'fw/pixelos'), { recursive: true });
    mkdirSync(join(dir, 'fw/apps'));
    writeFileSync(join(dir, 'fw/code.py'), 'print(1)\n');
    writeFileSync(join(dir, 'fw/apps/snake.py'), 'x = 1\n');
    writeFileSync(join(dir, 'fw/apps/_my_app.py'), 'y = 1\n');
    mkdirSync(join(dir, 'site/public/pixelos/firmware'), { recursive: true });
    writeFileSync(join(dir, 'site/public/pixelos/firmware/old.py'), 'old');
    cpSync('public/pixelos/webfakes.py', join(dir, 'site/public/pixelos/webfakes.py'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const release = (files: Record<string, string>) => writeFileSync(join(dir, 'fw/release.json'), JSON.stringify({ version: '2026.12.30-1', releasedAt: '2026-12-30T08:00:00Z', files: Object.entries(files).map(([path, text]) => ({ path, sha256: sha(text) })) }));
  const sync = () => spawnSync('node', [resolve('scripts/pixel-clock/copy-firmware.mjs'), join(dir, 'fw')], { encoding: 'utf8', env: { ...process.env, PIXEL_CLOCK_SITE: join(dir, 'site') } });
  const old = () => existsSync(join(dir, 'site/public/pixelos/firmware/old.py'));

  it('copies a release whose files all match', () => {
    release({ 'code.py': 'print(1)\n', 'apps/snake.py': 'x = 1\n', 'lib/seesaw.mpy': 'not in the repo' });
    const run = sync();
    expect(run.status, run.stderr).toBe(0);
    expect(old()).toBe(false);
    expect(JSON.parse(readFileSync(join(dir, 'site/public/pixelos/release.json'), 'utf8'))).toMatchObject({ version: '2026.12.30-1' });
  });
  it.each([
    ['a changed file', { 'code.py': 'print(2)\n', 'apps/snake.py': 'x = 1\n' }, 'changed since the release'],
    ['a file that is not in the release', { 'code.py': 'print(1)\n' }, 'not in the release'],
    ['a missing file', { 'code.py': 'print(1)\n', 'apps/snake.py': 'x = 1\n', 'apps/gone.py': '' }, 'not here'],
    ['the Wi-Fi file', { 'code.py': 'print(1)\n', 'apps/snake.py': 'x = 1\n', 'settings.toml': '' }, 'public copy'],
  ])('stops at %s and changes nothing', (_name, files, message) => {
    release(files);
    const run = sync();
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(message);
    expect(old()).toBe(true);
    expect(existsSync(join(dir, 'site/public/pixelos/release.json'))).toBe(false);
  });
  it('works without a release.json', () => {
    expect(sync().status).toBe(0);
    expect(existsSync(join(dir, 'site/public/pixelos/release.json'))).toBe(false);
  });
});
