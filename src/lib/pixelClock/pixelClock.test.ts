import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDb } from '../server/fakeDb.test-helper';
import { TABLES } from '../server/tables';

const mocked = vi.hoisted(() => ({ db: null as any }));
vi.mock('../server/db', () => ({ getDb: () => mocked.db }));

import { GET, PUT } from '@/app/api/pixel-clock/route';
import { ALL_ITEM_IDS, CHAPTERS, FIX, boldParts, sanitizeBuildDone } from './book';
import { MISSIONS, RACES, RANKS, XP_MAX, missionsDone, rankFor, sanitizeXp, totalXp } from './missions';

const TOKEN = 'pixel-token';
function seed() {
  mocked.db = new FakeDb({
    [TABLES.simpleUsers]: [
      { id: 'u1', username: 'kid', display_name: 'Kid', role: 'user', can_gift_items: false },
      { id: 'u2', username: 'other', display_name: 'Other', role: 'user', can_gift_items: false },
    ],
    [TABLES.userProfiles]: [{ id: 'p1', simple_user_id: 'u1' }, { id: 'p2', simple_user_id: 'u2' }],
    [TABLES.sessions]: [{ id: 's1', user_id: 'u1', token_hash: createHash('sha256').update(TOKEN).digest('hex'), persistent: true, expires_at: new Date(Date.now() + 60_000).toISOString(), last_seen_at: new Date().toISOString() }],
  });
}
const req = (method: string, body?: unknown, cookie = `bw_session=${TOKEN}`) => new Request('http://localhost/api/pixel-clock', {
  method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
});

describe('book data', () => {
  it('has the 20 build steps plus print, solder and code chapters', () => {
    expect(CHAPTERS.map((c) => c.key)).toEqual(['print', 'solder', 'build', 'code']);
    const build = CHAPTERS.find((c) => c.key === 'build')!;
    expect(build.items.map((i) => i.label)).toEqual(Array.from({ length: 20 }, (_, i) => `STEP ${i + 1}`));
    for (const chapter of CHAPTERS) expect(chapter.items.length, chapter.key).toBeGreaterThan(0);
    for (const item of build.items) {
      expect(item.img, item.id).toMatch(/^\/pixel-clock\/book\/step-\d\d\.webp$/);
      expect(item.do.length, item.id).toBeGreaterThan(0);
    }
    expect(new Set(ALL_ITEM_IDS).size).toBe(ALL_ITEM_IDS.length);
  });

  it('contains no personal paths, Wi-Fi secrets or course answer content', () => {
    const text = JSON.stringify({ CHAPTERS, FIX }).toLowerCase();
    for (const banned of ['/users/', '\\users\\', 'kpala', '~/dev', 'invent with dad', 'vault', 'answer key']) {
      expect(text, banned).not.toContain(banned);
    }
  });

  it('has FIX IT symptoms with ordered checks', () => {
    expect(FIX.rules[0]).toMatch(/Unplug first/);
    const symptoms = FIX.areas.flatMap((a) => a.symptoms);
    expect(symptoms.length).toBeGreaterThanOrEqual(20);
    for (const symptom of symptoms) expect(symptom.steps.length, symptom.title).toBeGreaterThan(0);
    expect(symptoms.map((s) => s.title)).toContain('The screen stays completely dark');
  });

  it('keeps only bold from book html', () => {
    expect(boldParts('Push <b>hard</b> &amp; <i>wait</i>')).toEqual([
      { text: 'Push ', bold: false }, { text: 'hard', bold: true }, { text: ' & wait', bold: false },
    ]);
  });

  it('cleans checklist ids', () => {
    expect(sanitizeBuildDone(['build-02', 'nope', 'build-01', 'build-01', 7])).toEqual(['build-01', 'build-02']);
    expect(sanitizeBuildDone('build-01')).toEqual([]);
  });
});

describe('XP and ranks', () => {
  it('matches the PIXEL LAB numbers', () => {
    expect(MISSIONS).toHaveLength(13);
    expect(RACES).toHaveLength(3);
    expect(XP_MAX).toBe(2025);
    expect(RANKS.map((r) => r.name)).toEqual(['PIXEL ROOKIE', 'BIT BUILDER', 'CIRCUIT SCOUT', 'WIRE WIZARD', 'CODE CAPTAIN', 'HEX HERO', 'MASTER INVENTOR']);
  });

  it('adds quiz + puzzle + races and clamps bad input', () => {
    const xp = sanitizeXp({ missions: { 0: { quiz: 90, puzzle: true }, 1: { quiz: 250, puzzle: 'yes' }, 2: { quiz: -5 }, 99: { quiz: 100 } }, races: { hex: true, bin: 'true', nope: true } });
    expect(xp).toEqual({ missions: { 0: { quiz: 90, puzzle: true }, 1: { quiz: 100, puzzle: false } }, races: { hex: true } });
    expect(totalXp(xp)).toBe(90 + 50 + 100 + 25);
    expect(missionsDone(xp)).toBe(1);
    expect(sanitizeXp('junk')).toEqual({ missions: {}, races: {} });
  });

  it('works out rank and progress to the next rank', () => {
    expect(rankFor(0).rank.name).toBe('PIXEL ROOKIE');
    expect(rankFor(249)).toMatchObject({ toNext: 1, next: { name: 'BIT BUILDER' } });
    expect(rankFor(250).rank.name).toBe('BIT BUILDER');
    expect(rankFor(650).progress).toBeCloseTo(0.5);
    expect(rankFor(2025)).toMatchObject({ rank: { name: 'MASTER INVENTOR' }, next: null, progress: 1 });
  });
});

describe('/api/pixel-clock', () => {
  beforeEach(seed);

  it('needs a signed-in player', async () => {
    expect((await GET(req('GET', undefined, ''))).status).toBe(401);
    expect((await PUT(req('PUT', { buildDone: [] }, ''))).status).toBe(401);
  });

  it('starts empty, then saves and reloads checklist, XP and code for this player only', async () => {
    await expect((await GET(req('GET'))).json()).resolves.toMatchObject({ buildDone: [], myAppCode: null });
    const saved = await PUT(req('PUT', { buildDone: ['build-01', 'hack'], xp: { missions: { 3: { quiz: 80, puzzle: true } } }, myAppCode: 'class App: pass', profile_id: 'p2' }));
    expect(saved.status).toBe(200);
    const rows = mocked.db.tables[TABLES.pixelClock];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ profile_id: 'p1', build_done: ['build-01'], my_app_code: 'class App: pass' });
    await PUT(req('PUT', { buildDone: ['build-01', 'build-02'] }));
    expect(mocked.db.tables[TABLES.pixelClock]).toHaveLength(1);
    const body = await (await GET(req('GET'))).json();
    expect(body.buildDone).toEqual(['build-01', 'build-02']);
    expect(body.xp.missions['3']).toEqual({ quiz: 80, puzzle: true });
    expect(body.myAppCode).toBe('class App: pass');
  });

  it('refuses oversized code and empty updates', async () => {
    expect((await PUT(req('PUT', { myAppCode: 'x'.repeat(30_001) }))).status).toBe(400);
    expect((await PUT(req('PUT', {}))).status).toBe(400);
    expect((await PUT(req('PUT', { buildDone: 'build-01' }))).status).toBe(400);
  });
});
