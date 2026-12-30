// Every /api/clock route against a real Postgres in memory (PGlite) with the real migrations.
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../../../scripts/pixel-clock/fake/supabase.mjs';
import { scryptHash } from '../../../scripts/pixel-clock/scrypt.mjs';

const mocked = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db', () => ({ getDb: () => mocked.db }));

import { GET as getClock } from '@/app/api/clock/route';
import { POST as pairStart } from '@/app/api/clock/pair/start/route';
import { POST as pairConfirm } from '@/app/api/clock/pair/confirm/route';
import { POST as unpair } from '@/app/api/clock/pair/unpair/route';
import { POST as addJob } from '@/app/api/clock/jobs/route';
import { GET as getJob } from '@/app/api/clock/jobs/[id]/route';
import { POST as approve } from '@/app/api/clock/jobs/[id]/approve/route';
import { POST as poll } from '@/app/api/clock/bridge/poll/route';
import { POST as result } from '@/app/api/clock/bridge/result/route';
import { GET as listApps } from '@/app/api/clock/apps/route';
import { DELETE as deleteApp, GET as getApp, PUT as putApp } from '@/app/api/clock/apps/[slug]/route';
import middleware from '@/middleware';
import { NextRequest } from 'next/server';
import { verifyPassword } from './passwords';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const TOKEN = 'bridge-token-0123456789-0123456789-abcdef';
const DAD = '864209';
const CODE = 'import random\n\nclass App:\n    NAME = "BALL"\n';
let supabase: Awaited<ReturnType<typeof createFakeSupabase>>;
let dadHash = '';

type Json = Record<string, any>;
const request = (who: string | null, body?: unknown, path = '/api/clock', headers: Record<string, string> = {}) => new Request(`http://localhost${path}`, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'content-type': 'application/json', ...(who ? { cookie: `bw_session=session-${who}` } : {}), ...headers },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
});
const at = <K extends string>(key: K, value: string) => ({ params: Promise.resolve({ [key]: value } as Record<K, string>) });
const read = async (response: Response): Promise<[number, Json]> => [response.status, await response.json()];
const bridge = (body: unknown, token = TOKEN) => request(null, body, '/api/clock/bridge/poll', { authorization: `Bearer ${token}` });
const STATUS = { online: true, v: '1', app: 'clock', state: '', apps: [['clock', 'CLOCK']], ringing: false, snoozing: false, pads: [1, 0], up: 9, mem: 9, set: { volume: 3 }, high: { snake: { score: 7 } } };
const doPoll = async (body: Json = {}) => {
  const [status, answer] = await read(await poll(bridge({ status: STATUS, ...body })));
  expect(status).toBe(200);
  return answer;
};
const say = (id: string, state: string, more: Json = {}) => result(request(null, { id, state, result: { message: '', checks: [], ...more } }, '/', { authorization: `Bearer ${TOKEN}` }));
const send = async (kind: string, payload: unknown, who = 'kid') => read(await addJob(request(who, { kind, payload })));

/** Pairs an account the honest way: start, the bridge shows the code, type it in. */
async function pair(who = 'kid') {
  await doPoll();
  expect((await pairStart(request(who, {}))).status).toBe(200);
  const { jobs } = await doPoll();
  expect((await pairConfirm(request(who, { code: jobs[0].payload.code }))).status).toBe(200);
}
/** A checked app whose install job now waits for DAD'S CODE. */
async function waitingForDad(code = CODE): Promise<string> {
  for (const kind of ['check', 'install']) {
    const [status, body] = await send(kind, { slug: 'ball', title: 'Ball', code });
    expect(status, JSON.stringify(body)).toBe(201);
    await doPoll();
    expect((await say(body.job.id, 'needs_dad', { message: 'It uses os.' })).status).toBe(200);
    if (kind === 'install') return body.job.id;
  }
  throw new Error('unreachable');
}

beforeAll(async () => {
  supabase = await createFakeSupabase();
  mocked.db = createClient('http://db', 'key', { auth: { persistSession: false }, global: { fetch: (input, init) => supabase.handle(new Request(input as string, init)) } });
  dadHash = await scryptHash(DAD);
}, 60_000);
afterAll(() => supabase?.close());

beforeEach(async () => {
  for (const table of ['bohdi_clock_devices', 'bohdi_simple_users', 'bohdi_app_secrets']) await supabase.sql(`DELETE FROM ${table}`);
  await supabase.sql('INSERT INTO bohdi_clock_devices (token_hash) VALUES ($1)', [sha(TOKEN)]);
  await supabase.sql("INSERT INTO bohdi_app_secrets (key, value) VALUES ('pixel_clock_dad_code_hash', $1)", [dadHash]);
  for (const who of ['kid', 'other']) {
    const [user] = await supabase.sql("INSERT INTO bohdi_simple_users (username, password_hash, display_name) VALUES ($1, 'x', $1) RETURNING id", [who]) as Json[];
    await supabase.sql('INSERT INTO bohdi_user_profiles (simple_user_id, username) VALUES ($1, $2)', [user.id, who]);
    await supabase.sql("INSERT INTO bohdi_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day')", [user.id, sha(`session-${who}`)]);
  }
});

describe('who may touch the clock', () => {
  const uuid = '3b241101-e2bb-4255-8caf-4136c566a962';
  const routes: Array<[string, (who: string | null) => Promise<Response>]> = [
    ['unpair', (who) => unpair(request(who, {}))],
    ['add a job', (who) => addJob(request(who, { kind: 'open', payload: { app: 'snake' } }))],
    ['read a job', (who) => getJob(request(who), at('id', uuid))],
    ['approve a job', (who) => approve(request(who, { code: DAD }), at('id', uuid))],
  ];

  it('answers 401 to nobody, on every person route', async () => {
    for (const [name, call] of routes) expect((await call(null)).status, name).toBe(401);
    expect((await getClock(request(null))).status).toBe(401);
    expect((await pairStart(request(null, {}))).status).toBe(401);
    expect((await pairConfirm(request(null, { code: '123456' }))).status).toBe(401);
    expect((await listApps(request(null))).status).toBe(401);
    for (const call of [getApp, putApp, deleteApp]) expect((await call(request(null, {}), at('slug', 'ball'))).status).toBe(401);
  });

  it('answers 403 to a signed-in player without the clock, and to another account', async () => {
    for (const [name, call] of routes) expect((await call('kid')).status, name).toBe(403);
    await pair('kid');
    for (const [name, call] of routes) expect((await call('other')).status, name).toBe(403);
    const [, view] = await read(await getClock(request('other')));
    expect(view).toMatchObject({ paired: false, takenByOther: true, canPair: false, status: null, manifest: null, jobs: [], apps: [], lastSeenAt: null });
    expect((await read(await pairStart(request('other', {}))))[0]).toBe(409);
  });

  it('keeps other sites out (Origin and content type)', () => {
    const post = (headers: Record<string, string>) => middleware(new NextRequest('https://bohdi.example/api/clock/jobs', { method: 'POST', headers })).status;
    expect(post({ 'content-type': 'application/json', origin: 'https://evil.example' })).toBe(403);
    expect(post({ 'content-type': 'text/plain', origin: 'https://bohdi.example' })).toBe(403);
    expect(post({ 'content-type': 'application/json', origin: 'https://bohdi.example' })).toBe(200);
    expect(post({ 'content-type': 'application/json' })).toBe(200);          // the bridge sends no Origin
  });
});

describe('pairing', () => {
  it('shows the code only on the clock, and stores only its hash', async () => {
    await doPoll();
    const [status, body] = await read(await pairStart(request('kid', {})));
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(['expiresAt', 'ok']);
    const { jobs } = await doPoll();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: 'pair', dadApproved: false });
    const code = jobs[0].payload.code;
    expect(code).toMatch(/^\d{6}$/);
    const everything = JSON.stringify([await supabase.sql('SELECT * FROM bohdi_clock_devices'), await supabase.sql('SELECT payload, result FROM bohdi_clock_jobs')]);
    expect(everything).not.toContain(`"${code}"`);
    expect((await doPoll()).jobs).toEqual([]);
    expect((await read(await pairConfirm(request('kid', { code }))))).toEqual([200, { paired: true }]);
    expect((await read(await getClock(request('kid'))))[1]).toMatchObject({ paired: true, bridgeOnline: true, status: { online: true, pads: [true, false], high: { snake: { score: 7 } } } });
  });

  it('refuses a replayed code, an old code, and a code started by someone else', async () => {
    await doPoll();
    await pairStart(request('kid', {}));
    const code = (await doPoll()).jobs[0].payload.code;
    expect((await pairConfirm(request('other', { code }))).status).toBe(409);
    expect((await pairConfirm(request('kid', { code }))).status).toBe(200);
    await unpair(request('kid', {}));
    expect((await pairConfirm(request('kid', { code }))).status).toBe(409);

    await pairStart(request('kid', {}));
    const next = (await doPoll()).jobs[0].payload.code;
    await supabase.sql("UPDATE bohdi_clock_devices SET pair_expires_at = NOW() - INTERVAL '1 second'");
    expect((await pairConfirm(request('kid', { code: next }))).status).toBe(409);
  });

  it('allows 5 tries for a code, even all at once, and then not even the right one', async () => {
    await doPoll();
    await pairStart(request('kid', {}));
    const code = (await doPoll()).jobs[0].payload.code as string;
    const wrong = code === '111111' ? '222222' : '111111';
    const answers = await Promise.all(Array.from({ length: 7 }, () => pairConfirm(request('kid', { code: wrong }))));
    expect(answers.map((r) => r.status).sort()).toEqual([401, 401, 401, 401, 429, 429, 429]);
    expect((await pairConfirm(request('kid', { code }))).status).toBe(429);
  });

  it('gives at most 5 codes an hour', async () => {
    await doPoll();
    for (let n = 0; n < 5; n++) expect((await pairStart(request('kid', {}))).status).toBe(200);
    expect((await pairStart(request('kid', {}))).status).toBe(429);
    expect((await doPoll()).jobs).toHaveLength(1);          // only the newest code goes to the clock
    await supabase.sql("UPDATE bohdi_clock_devices SET pair_window_at = NOW() - INTERVAL '61 minutes'");
    expect((await pairStart(request('kid', {}))).status).toBe(200);
  });

  it('says so when the helper or the clock is off, without using up a code', async () => {
    expect((await read(await pairStart(request('kid', {}))))[1].error).toContain('asleep');
    await doPoll({ status: { ...STATUS, online: false } });
    expect((await read(await pairStart(request('kid', {}))))[1].error).toContain('clock is off');
    expect((await supabase.sql('SELECT pair_starts FROM bohdi_clock_devices'))[0]).toEqual({ pair_starts: 0 });
  });

  it('tells him why the code is not on the screen', async () => {
    await doPoll();
    const why = async () => (await read(await getClock(request('kid'))))[1].pairError;
    await pairStart(request('kid', {}));
    const id = (await doPoll()).jobs[0].id;
    expect(await why()).toBeNull();
    await say(id, 'failed', { message: 'The alarm is ringing right now.' });
    expect(await why()).toContain('alarm is ringing');
    expect((await read(await getClock(request('other'))))[1].pairError).toBeNull();
    await pairStart(request('kid', {}));
    expect(await why()).toBeNull();
  });

  it('unpairs, and drops what was still waiting', async () => {
    await pair();
    const [, wait] = await send('remove', { slug: 'ball' });
    await doPoll();
    await say(wait.job.id, 'waiting', { message: 'The alarm rings.' });
    await send('open', { app: 'snake' });
    expect((await unpair(request('kid', {}))).status).toBe(200);
    expect((await doPoll()).jobs).toEqual([]);
    expect((await read(await getClock(request('kid'))))[1]).toMatchObject({ paired: false, canPair: true });
    await supabase.sql("UPDATE bohdi_clock_jobs SET updated_at = NOW() - INTERVAL '5 minutes'");
    await pair();
    expect((await doPoll()).jobs).toEqual([]);          // nothing from before comes back
    expect((await say(wait.job.id, 'done')).status).toBe(409);
  });
});

describe('jobs', () => {
  beforeEach(() => pair());

  it('hands each job to exactly one poll', async () => {
    const [status, body] = await send('open', { app: 'snake', extra: 'x' });
    expect(status).toBe(201);
    const polls = await Promise.all([doPoll(), doPoll(), doPoll()]);
    const jobs = polls.flatMap((p) => p.jobs);
    expect(jobs).toEqual([{ id: body.job.id, kind: 'open', payload: { app: 'snake' }, dadApproved: false }]);
    expect((await say(body.job.id, 'done', { message: 'Open!' })).status).toBe(200);
    expect((await say(body.job.id, 'done')).status).toBe(200);          // said twice: fine
    expect((await say(body.job.id, 'failed')).status).toBe(409);        // over is over
    const [, read1] = await read(await getJob(request('kid'), at('id', body.job.id)));
    expect(read1.job).toMatchObject({ state: 'done', result: { message: 'Open!' } });
  });

  it('refuses pair jobs, unknown kinds and bad payloads', async () => {
    const bad: Array<[string, unknown]> = [
      ['pair', { code: '123456' }], ['reboot', {}], ['set', {}], ['set', { volume: 6 }], ['set', { volume: 2, wifi: 'x' }], ['set', { constructor: 1 }], ['set', { name: 'toolongname1' }],
      ['set', { name: 'bohdi' }], ['set', { alarm_hour: 24 }], ['set', { brightness: 2.5 }], ['open', { app: '../code' }], ['open', {}], ['say', { text: '  ' }], ['say', { text: '🙂' }],
      ['check', { slug: '../code', code: CODE }], ['check', { slug: 'ball', code: '' }], ['check', { slug: 'ball', code: 'x'.repeat(30_001) }], ['check', { slug: 'ball', code: 'a\u0000b' }], ['check', { slug: 'ball', code: '# \ud83d' }],
      ['install', { slug: 'ball', title: '', code: CODE }], ['remove', { slug: 'Ball' }], ['remove', { slug: 'a'.repeat(17) }],
    ];
    for (const [kind, payload] of bad) expect((await send(kind, payload))[0], `${kind} ${JSON.stringify(payload)?.slice(0, 40)}`).toBe(400);
    expect((await addJob(request('kid', 'not json'))).status).toBe(400);
    expect((await addJob(request('kid', JSON.stringify({ kind: 'check', payload: { slug: 'a', code: 'x'.repeat(200_000) } })))).status).toBe(413);
  });

  it('sends messages in letters the clock has, and settings together', async () => {
    await send('say', { text: 'Hey “Bohdi”, it’s time 🙂 go!' });
    await send('set', { volume: 1 });
    await send('set', { volume: 2, alarm_on: true });
    const { jobs } = await doPoll();
    expect(jobs.map((j: Json) => j.payload)).toEqual([{ text: "HEY BOHDI , IT'S TIME GO!", secs: 10 }, { volume: 2, alarm_on: true }]);
  });

  it('expires a job nobody started in 10 minutes, but not a waiting one', async () => {
    const [, old] = await send('open', { app: 'snake' });
    await supabase.sql("UPDATE bohdi_clock_jobs SET created_at = NOW() - INTERVAL '11 minutes', updated_at = NOW() - INTERVAL '11 minutes'");
    expect((await doPoll()).jobs).toEqual([]);
    expect((await read(await getJob(request('kid'), at('id', old.job.id))))[1].job.state).toBe('expired');
    expect((await say(old.job.id, 'done')).status).toBe(409);

    const [, wait] = await send('remove', { slug: 'ball' });
    await doPoll();
    await say(wait.job.id, 'waiting', { message: 'The alarm rings.' });
    expect((await doPoll()).jobs).toEqual([]);
    await supabase.sql("UPDATE bohdi_clock_jobs SET created_at = NOW() - INTERVAL '30 minutes', updated_at = NOW() - INTERVAL '20 minutes' WHERE state = 'waiting'");
    expect((await doPoll()).jobs.map((j: Json) => j.id)).toEqual([wait.job.id]);          // handed out again: a restarted bridge forgets
    expect((await say(wait.job.id, 'done')).status).toBe(200);
  });

  it('hands app work out again when the bridge went silent, but a quick wish only once', async () => {
    const [, check] = await send('check', { slug: 'ball', code: CODE });
    const [, open] = await send('open', { app: 'snake' });
    expect((await doPoll()).jobs).toHaveLength(2);
    expect((await doPoll()).jobs).toEqual([]);
    const older = (minutes: number) => supabase.sql(`UPDATE bohdi_clock_jobs SET updated_at = NOW() - INTERVAL '${minutes} minutes'`);
    await older(2);
    const again = (await doPoll()).jobs;
    expect(again.map((j: Json) => j.id)).toEqual([check.job.id]);
    expect(again[0].payload.code).toBe(CODE);
    await say(open.job.id, 'done');
    await say(check.job.id, 'running');
    await older(3);
    expect((await doPoll()).jobs).toEqual([]);
    await older(6);
    expect((await doPoll()).jobs.map((j: Json) => j.id)).toEqual([check.job.id]);
    await older(11);                                         // handing it out didn't make it younger
    expect((await doPoll()).jobs).toEqual([]);
    expect((await read(await getJob(request('kid'), at('id', check.job.id))))[1].job.state).toBe('failed');
  });

  it('does one app at a time and stops a flood', async () => {
    const [, first] = await send('check', { slug: 'ball', code: CODE });
    await doPoll();
    expect((await send('check', { slug: 'apple', code: CODE }))[0]).toBe(409);
    await say(first.job.id, 'done');
    const answers = [];
    for (let n = 0; n < 32; n++) answers.push((await send('open', { app: 'snake' }))[0]);
    expect(answers.at(-1)).toBe(429);
    expect((await doPoll()).jobs).toHaveLength(1);          // the newest wish wins
  });

  it('refuses what needs the clock while it is off, but still checks code', async () => {
    await doPoll({ status: { ...STATUS, online: false } });
    expect((await send('open', { app: 'snake' }))[0]).toBe(409);
    expect((await send('check', { slug: 'ball', code: CODE }))[0]).toBe(201);
    await supabase.sql("UPDATE bohdi_clock_devices SET last_seen_at = NOW() - INTERVAL '5 minutes'");
    expect((await send('check', { slug: 'ball', code: CODE }))[1].error).toContain('asleep');
  });

  it('never shows the code of a job, or a job of someone else', async () => {
    const [, body] = await send('check', { slug: 'ball', code: CODE });
    expect(JSON.stringify(body)).not.toContain('class App');
    expect(JSON.stringify((await read(await getClock(request('kid'))))[1])).not.toContain('class App');
    expect(body.job).toMatchObject({ slug: 'ball', codeHash: sha(CODE) });
    await unpair(request('kid', {}));
    await pair('other');
    expect((await getJob(request('other'), at('id', body.job.id))).status).toBe(404);
    expect((await getJob(request('other'), at('id', 'nope'))).status).toBe(404);
  });
});

describe("install and DAD'S CODE", () => {
  beforeEach(() => pair());

  it('installs only code that was checked, exactly as it was', async () => {
    const app = { slug: 'ball', title: 'Ball', code: CODE };
    expect((await send('install', app))[0]).toBe(409);
    const [, check] = await send('check', app);
    await doPoll();
    expect((await send('install', app))[0]).toBe(409);          // not finished
    await say(check.job.id, 'done');
    expect((await send('install', { ...app, code: `${CODE}# changed\n` }))[0]).toBe(409);
    expect((await send('install', { ...app, slug: 'apple' }))[0]).toBe(409);
    expect((await send('install', app))[0]).toBe(201);
    expect((await doPoll()).jobs[0]).toMatchObject({ kind: 'install', payload: app, dadApproved: false });
  });

  it('remembers a check, also after 40 other wishes', async () => {
    const app = { slug: 'ball', title: 'Ball', code: CODE };
    const [, check] = await send('check', app);
    await doPoll();
    await say(check.job.id, 'done');
    await supabase.sql(`INSERT INTO bohdi_clock_jobs (device_id, profile_id, kind, state) SELECT device_id, profile_id, 'open', 'done' FROM bohdi_clock_jobs, generate_series(1, 45) WHERE id = $1`, [check.job.id]);
    await supabase.sql("UPDATE bohdi_clock_jobs SET created_at = NOW() - INTERVAL '5 minutes' WHERE kind = 'check'");
    await supabase.sql("UPDATE bohdi_clock_jobs SET created_at = NOW() - INTERVAL '3 minutes' WHERE kind = 'open'");
    expect((await send('install', app))[0]).toBe(201);
  });

  it('never installs code that failed its check', async () => {
    const app = { slug: 'ball', title: 'Ball', code: CODE };
    const [, check] = await send('check', app);
    await doPoll();
    await say(check.job.id, 'failed', { message: 'Line 3', line: 3 });
    expect((await send('install', app))[0]).toBe(409);
    expect((await approve(request('kid', { code: DAD }), at('id', check.job.id))).status).toBe(409);
  });

  it('has room for 6 apps', async () => {
    const [, check] = await send('check', { slug: 'ball', code: CODE });
    await doPoll({ manifest: { release: '1', files: [], myApps: 'abcdef'.split('').map((slug) => ({ slug, sha256: sha(slug) })) } });
    await say(check.job.id, 'done');
    expect((await send('install', { slug: 'ball', title: 'Ball', code: CODE }))[1].error).toContain('room for 6');
  });

  it("goes on after DAD'S CODE, for exactly this job, once", async () => {
    const id = await waitingForDad();
    expect((await doPoll()).jobs).toEqual([]);
    expect((await approve(request('other', { code: DAD }), at('id', id))).status).toBe(403);
    expect((await approve(request('kid', { code: 'abcd' }), at('id', id))).status).toBe(400);
    const [status, body] = await read(await approve(request('kid', { code: DAD }), at('id', id)));
    expect([status, body.job.state]).toEqual([200, 'queued']);
    expect((await approve(request('kid', { code: DAD }), at('id', id))).status).toBe(409);
    expect((await doPoll()).jobs).toEqual([{ id, kind: 'install', payload: { slug: 'ball', title: 'Ball', code: CODE }, dadApproved: true }]);
    await say(id, 'done');
    expect((await send('install', { slug: 'ball', title: 'Ball', code: CODE }))[0]).toBe(201);
    expect((await doPoll()).jobs[0].dadApproved).toBe(false);          // the next one needs him again
  });

  it('locks the pad after 5 wrong codes: the sixth try fails, even the right code', async () => {
    const id = await waitingForDad();
    const answers = await Promise.all(Array.from({ length: 6 }, () => approve(request('kid', { code: '1111' }), at('id', id))));
    expect(answers.map((r) => r.status).sort()).toEqual([401, 401, 401, 401, 429, 429]);
    expect((await approve(request('kid', { code: DAD }), at('id', id))).status).toBe(429);
    await supabase.sql("UPDATE bohdi_clock_devices SET dad_locked_until = NOW() + INTERVAL '1 second' - INTERVAL '2 seconds'");
    expect((await approve(request('kid', { code: '1111' }), at('id', id))).status).toBe(401);          // counting starts again
    expect((await approve(request('kid', { code: DAD }), at('id', id))).status).toBe(200);
    expect((await supabase.sql('SELECT dad_tries, dad_locked_until FROM bohdi_clock_devices'))[0]).toEqual({ dad_tries: 0, dad_locked_until: null });
  });

  it('does not approve or hand out a job whose code was changed', async () => {
    const id = await waitingForDad();
    await supabase.sql(`UPDATE bohdi_clock_jobs SET payload = jsonb_set(payload, '{code}', '"evil"') WHERE id = $1`, [id]);
    expect((await approve(request('kid', { code: DAD }), at('id', id))).status).toBe(409);
    const again = await waitingForDad();
    expect((await approve(request('kid', { code: DAD }), at('id', again))).status).toBe(200);
    await supabase.sql(`UPDATE bohdi_clock_jobs SET payload = jsonb_set(payload, '{code}', '"evil"') WHERE id = $1`, [again]);
    expect((await doPoll()).jobs).toEqual([]);
    expect((await read(await getJob(request('kid'), at('id', again))))[1].job.state).toBe('failed');
  });

  it('says so when Dad has no code yet', async () => {
    const id = await waitingForDad();
    await supabase.sql('DELETE FROM bohdi_app_secrets');
    expect((await read(await approve(request('kid', { code: DAD }), at('id', id))))[1].error).toContain('not made his code');
  });

  it('reads scrypt hashes made by the bridge\'s set-dad-code.command and by clock-setup.mjs', async () => {
    // firmware/bridge/secrets_db.py make_hash("864209")
    expect((await verifyPassword(DAD, 'scrypt$16384$8$1$8XFvY4p8bu+DjHV2MzRbIg==$9oiUbvre3n6HZ/xxKZiKZ4YWYowRFvBOkW/PLlwH9HnL+FXqvrum2eAy5/+IDgoLKm0B2IWwPi2lSboNLqVoIA==')).ok).toBe(true);

    expect((await verifyPassword(DAD, dadHash)).ok).toBe(true);
    expect((await verifyPassword('864208', dadHash)).ok).toBe(false);
  });
});

describe('the bridge', () => {
  it('needs the right token', async () => {
    for (const token of ['wrong-token-0123456789-0123456789-abcdef', 'short', '', sha(TOKEN)]) {
      expect((await poll(bridge({}, token))).status, token).toBe(401);
      expect((await result(request(null, {}, '/', { authorization: `Bearer ${token}` }))).status).toBe(401);
    }
    expect((await poll(request('kid', {}))).status).toBe(401);
  });

  it('polls slowly when nobody is there, fast when somebody looks', async () => {
    expect((await doPoll()).next).toBe(15);
    await pair();
    expect((await doPoll()).next).toBe(2);
    await supabase.sql("UPDATE bohdi_clock_devices SET active_at = NOW() - INTERVAL '1 hour'");
    await getClock(request('kid', undefined, '/api/clock?idle=1'));
    expect((await doPoll()).next).toBe(15);
    await getClock(request('kid'));
    expect((await doPoll()).next).toBe(2);
  });

  it('keeps only what the contract knows, and refuses too much', async () => {
    await pair();
    await doPoll({ status: { ...STATUS, ip: '192.168.1.2', password: 'x', apps: [['snake', 'SNAKE'], 'junk'], high: { snake: { score: 'NaN' } } }, manifest: { release: '2026.12.30-1', checkedAt: 'now', files: [{ path: 'code.py', sha256: sha('a'), ok: true }, { path: 1 }], secret: 'x' } });
    const [, view] = await read(await getClock(request('kid')));
    expect(JSON.stringify(view)).not.toMatch(/192\.168|password|secret/);
    expect(view.status).toMatchObject({ apps: [['snake', 'SNAKE']], high: { snake: {} } });
    expect(view.manifest).toMatchObject({ release: '2026.12.30-1', files: [{ path: 'code.py', ok: true }], myApps: [] });
    expect((await poll(bridge({ status: STATUS, junk: 'x'.repeat(100_001) }))).status).toBe(413);
  });

  it("can't finish a job of another clock, or one it wasn't given", async () => {
    await pair();
    const [, body] = await send('open', { app: 'snake' });
    expect((await say(body.job.id, 'done')).status).toBe(409);
    const other = 'other-bridge-0123456789-0123456789-abcdef';
    await supabase.sql("INSERT INTO bohdi_clock_devices (name, token_hash) VALUES ('second', $1)", [sha(other)]);
    await doPoll();
    expect((await result(request(null, { id: body.job.id, state: 'done' }, '/', { authorization: `Bearer ${other}` }))).status).toBe(404);
    for (const bad of [{ id: 'x', state: 'done' }, { id: body.job.id, state: 'queued' }, {}]) {
      expect((await result(request(null, bad, '/', { authorization: `Bearer ${TOKEN}` }))).status).toBe(400);
    }
  });
});

describe('saved apps', () => {
  const save = async (slug: string, body: Json, who = 'kid') => read(await putApp(request(who, body), at('slug', slug)));

  it('keeps versions when asked, newest first, 12 at most, and only for their owner', async () => {
    await save('ball', { title: 'Ball', code: 'v1', keep: true });
    await save('ball', { title: 'Ball', code: 'draft' });
    await save('ball', { title: 'Ball', code: 'v2', keep: true });
    const [status, body] = await save('ball', { title: 'Ball', code: 'v2', keep: true });
    expect(status).toBe(200);
    expect(body.app).toMatchObject({ slug: 'ball', code: 'v2', codeHash: sha('v2') });
    expect(body.app.versions.map((v: Json) => [v.n, v.code])).toEqual([[2, 'v2'], [1, 'v1']]);
    for (let n = 3; n < 20; n++) await save('ball', { title: 'Ball', code: `v${n}`, keep: true });
    const [, full] = await read(await getApp(request('kid'), at('slug', 'ball')));
    expect(full.app.versions).toHaveLength(12);
    expect(full.app.versions[0]).toMatchObject({ n: 19, code: 'v19' });
    expect((await getApp(request('other'), at('slug', 'ball'))).status).toBe(404);
    await deleteApp(request('other', {}), at('slug', 'ball'));
    expect((await read(await listApps(request('kid'))))[1].apps).toEqual([expect.objectContaining({ slug: 'ball', codeHash: sha('v19') })]);
    await deleteApp(request('kid', {}), at('slug', 'ball'));
    expect((await read(await listApps(request('kid'))))[1].apps).toEqual([]);
  });

  it('refuses bad names, bad code and a 13th app', async () => {
    for (const [slug, body] of [['Ball', { title: 'Ball', code: 'x' }], ['ball', { title: '<b>', code: 'x' }], ['ball', { title: 'Ball', code: '' }], ['ball', { title: 'Ball', code: 'x'.repeat(30_001) }]] as Array<[string, Json]>) {
      expect((await save(slug, body))[0]).toBe(400);
    }
    for (let n = 0; n < 12; n++) expect((await save(`app_${n}`, { title: `App ${n}`, code: 'x' }))[0]).toBe(200);
    expect((await save('one_more', { title: 'More', code: 'x' }))[0]).toBe(409);
    expect((await save('app_3', { title: 'App 3', code: 'y' }))[0]).toBe(200);
  });
});

describe('migration 005', () => {
  it('can run twice, and gives the public roles nothing', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync('migrations/005_pixel_clock_cloud.sql', 'utf8');
    await supabase.db.exec('RESET ROLE');
    await supabase.db.exec(sql);
    await supabase.db.exec('SET ROLE service_role');
    const tables = await supabase.sql("SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('bohdi_clock_devices', 'bohdi_clock_jobs', 'bohdi_clock_apps')") as Json[];
    expect(tables).toHaveLength(3);
    expect(tables.every((t) => t.relrowsecurity)).toBe(true);
    for (const role of ['anon', 'authenticated']) {
      const [{ open }] = await supabase.sql(`SELECT COUNT(*)::int AS open FROM (
        SELECT 1 FROM pg_class c WHERE c.relname LIKE 'bohdi_clock%' AND c.relkind = 'r' AND has_table_privilege($1, c.oid, 'SELECT, INSERT, UPDATE, DELETE')
        UNION ALL SELECT 1 FROM pg_proc p WHERE p.proname LIKE 'bohdi_%clock%' AND has_function_privilege($1, p.oid, 'EXECUTE')) x`, [role]) as Json[];
      expect(open, role).toBe(0);
    }
  });
});
