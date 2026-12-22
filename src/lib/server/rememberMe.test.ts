import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDb } from './fakeDb.test-helper';
import { TABLES } from './tables';

const mocked = vi.hoisted(() => ({ db: null as any }));
vi.mock('./db', () => ({ getDb: () => mocked.db }));

import { POST as login } from '@/app/api/auth/login/route';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { GET as getMe } from '@/app/api/auth/me/route';
import { POST as revokeSessions } from '@/app/api/admin/revoke-sessions/route';
import { AUTH_MESSAGES, friendlyAuthError, normalizeUsername } from '@/lib/authMessages';
import { hashPassword } from './passwords';
import { REMEMBER_MAX_AGE, SHORT_MAX_AGE, getSessionUser } from './session';

const DAY = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

async function seedUser(username = 'kiddo', role = 'user') {
  mocked.db.tables[TABLES.simpleUsers].push({
    id: `u-${username}`, username, display_name: username, password_hash: await hashPassword('right-pass'),
    created_at: '', role, can_gift_items: false, failed_login_count: 0, locked_until: null,
  });
  mocked.db.tables[TABLES.userProfiles].push({ id: `p-${username}`, simple_user_id: `u-${username}` });
}

function post(path: string, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
}

function sessionCookie(response: Response) {
  const header = response.headers.get('set-cookie') || '';
  return { header, token: header.split('bw_session=')[1].split(';')[0] };
}

describe('keep me signed in', () => {
  beforeEach(() => { mocked.db = new FakeDb({}); delete process.env.SIGNUP_CODE; });

  it('gives a 180-day httpOnly cookie and a persistent session row when remember is ticked', async () => {
    await seedUser();
    const response = await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: true }));
    expect(response.status).toBe(200);
    const { header } = sessionCookie(response);
    expect(header).toContain('HttpOnly');
    expect(header).toMatch(new RegExp(`Max-Age=${REMEMBER_MAX_AGE}`));
    const row = mocked.db.tables[TABLES.sessions][0];
    expect(row.persistent).toBe(true);
    const lifetime = new Date(row.expires_at).getTime() - Date.now();
    expect(lifetime).toBeGreaterThan(179 * DAY);
    expect(lifetime).toBeLessThanOrEqual(180 * DAY + 1000);
  });

  it('gives a browser-session cookie (no Max-Age) and a short row when remember is not ticked', async () => {
    await seedUser();
    const response = await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass' }));
    const { header } = sessionCookie(response);
    expect(header).toContain('HttpOnly');
    expect(header).not.toMatch(/Max-Age/i);
    expect(header).not.toMatch(/Expires/i);
    const row = mocked.db.tables[TABLES.sessions][0];
    expect(row.persistent).toBe(false);
    expect(new Date(row.expires_at).getTime() - Date.now()).toBeLessThanOrEqual(SHORT_MAX_AGE * 1000 + 1000);
  });

  it('only treats literal true as remember (no truthy strings)', async () => {
    await seedUser();
    await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: 'yes' }));
    expect(mocked.db.tables[TABLES.sessions][0].persistent).toBe(false);
  });

  it('slides a remembered session forward when it is used after a day (rolling refresh)', async () => {
    await seedUser();
    const token = 'remembered-token';
    const lastSeen = new Date(Date.now() - 2 * DAY).toISOString();
    mocked.db.tables[TABLES.sessions].push({
      id: 's1', user_id: 'u-kiddo', token_hash: hash(token), persistent: true,
      expires_at: new Date(Date.now() + 10 * DAY).toISOString(), last_seen_at: lastSeen,
    });
    const user = await getSessionUser(new Request('http://localhost/api/auth/me', { headers: { cookie: `bw_session=${token}` } }));
    expect(user?.username).toBe('kiddo');
    const row = mocked.db.tables[TABLES.sessions][0];
    expect(new Date(row.expires_at).getTime() - Date.now()).toBeGreaterThan(179 * DAY);
    expect(row.last_seen_at).not.toBe(lastSeen);
  });

  it('never extends an expired remembered session', async () => {
    await seedUser();
    const token = 'old-token';
    mocked.db.tables[TABLES.sessions].push({
      id: 's1', user_id: 'u-kiddo', token_hash: hash(token), persistent: true,
      expires_at: new Date(Date.now() - 1000).toISOString(), last_seen_at: new Date(Date.now() - 181 * DAY).toISOString(),
    });
    const response = await getMe(new Request('http://localhost/api/auth/me', { headers: { cookie: `bw_session=${token}` } }));
    expect(response.status).toBe(401);
    expect(mocked.db.tables[TABLES.sessions]).toHaveLength(0);
  });

  it('signing out deletes the remembered session; "everywhere" deletes them all', async () => {
    await seedUser();
    const first = sessionCookie(await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: true })));
    const second = sessionCookie(await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: true })));
    expect(mocked.db.tables[TABLES.sessions]).toHaveLength(2);

    const out = await logout(post('/api/auth/logout', {}, { cookie: `bw_session=${first.token}` }));
    expect(out.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    expect(mocked.db.tables[TABLES.sessions]).toHaveLength(1);

    sessionCookie(await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: true })));
    expect(mocked.db.tables[TABLES.sessions]).toHaveLength(2);
    await logout(post('/api/auth/logout', { everywhere: true }, { cookie: `bw_session=${second.token}` }));
    expect(mocked.db.tables[TABLES.sessions]).toHaveLength(0);
  });

  it('lets an admin revoke a user\'s remembered sessions, but not a regular user', async () => {
    await seedUser('kiddo');
    await seedUser('dad', 'admin');
    const kid = sessionCookie(await login(post('/api/auth/login', { username: 'kiddo', password: 'right-pass', remember: true })));
    const dad = sessionCookie(await login(post('/api/auth/login', { username: 'dad', password: 'right-pass' })));

    const denied = await revokeSessions(post('/api/admin/revoke-sessions', { targetUserId: 'u-dad' }, { cookie: `bw_session=${kid.token}` }));
    expect(denied.status).toBe(403);

    const ok = await revokeSessions(post('/api/admin/revoke-sessions', { targetUserId: 'u-kiddo' }, { cookie: `bw_session=${dad.token}` }));
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({ success: true, revoked: 1 });
    const after = await getMe(new Request('http://localhost/api/auth/me', { headers: { cookie: `bw_session=${kid.token}` } }));
    expect(after.status).toBe(401);
  });

  it('stops an admin from revoking a superuser', async () => {
    await seedUser('dad', 'admin');
    await seedUser('boss', 'superuser');
    const dad = sessionCookie(await login(post('/api/auth/login', { username: 'dad', password: 'right-pass' })));
    const response = await revokeSessions(post('/api/admin/revoke-sessions', { targetUserId: 'u-boss' }, { cookie: `bw_session=${dad.token}` }));
    expect(response.status).toBe(403);
  });
});

describe('case-insensitive usernames', () => {
  beforeEach(() => { mocked.db = new FakeDb({}); delete process.env.SIGNUP_CODE; });

  it('signs in with any capitalisation and surrounding spaces', async () => {
    await seedUser('kiddo');
    for (const name of ['Kiddo', 'KIDDO', '  kIdDo ']) {
      const response = await login(post('/api/auth/login', { username: name, password: 'right-pass' }));
      expect(response.status, name).toBe(200);
    }
  });

  it('stores new usernames lowercased and refuses a different-case duplicate', async () => {
    const first = await signup(post('/api/auth/signup', { username: 'CoolKid', password: 'secret1' }));
    expect(first.status).toBe(201);
    expect(mocked.db.tables[TABLES.simpleUsers][0].username).toBe('coolkid');
    const duplicate = await signup(post('/api/auth/signup', { username: 'COOLKID', password: 'secret1' }));
    expect(duplicate.status).toBe(400);
    await expect(duplicate.json()).resolves.toEqual({ error: AUTH_MESSAGES.usernameTaken });
  });

  it('shares one lockout across capitalisations (no bypass by changing case)', async () => {
    await seedUser('kiddo');
    const names = ['kiddo', 'Kiddo', 'KIDDO', 'kIDDO', 'KiDdO'];
    for (const name of names) await login(post('/api/auth/login', { username: name, password: 'wrong' }));
    const response = await login(post('/api/auth/login', { username: 'KIDDO', password: 'right-pass' }));
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({ error: AUTH_MESSAGES.locked });
  });

  it('gives the same friendly message for unknown user and wrong password', async () => {
    await seedUser('kiddo');
    const wrong = await login(post('/api/auth/login', { username: 'kiddo', password: 'nope' }));
    const missing = await login(post('/api/auth/login', { username: 'nobody', password: 'nope' }));
    expect(await wrong.json()).toEqual({ error: AUTH_MESSAGES.badLogin });
    expect(await missing.json()).toEqual({ error: AUTH_MESSAGES.badLogin });
  });
});

describe('friendly messages', () => {
  it('normalizes usernames like the server', () => {
    expect(normalizeUsername(' Bo_Hd1 ')).toBe('bo_hd1');
    expect(normalizeUsername('no spaces')).toBeNull();
    expect(normalizeUsername('ab')).toBeNull();
  });

  it('turns old or technical errors into kid-readable sentences', () => {
    expect(friendlyAuthError('Invalid username or password')).toBe(AUTH_MESSAGES.badLogin);
    expect(friendlyAuthError('Too many tries. Wait 5 minutes and try again.')).toBe(AUTH_MESSAGES.locked);
    expect(friendlyAuthError('Username already taken')).toBe(AUTH_MESSAGES.usernameTaken);
    expect(friendlyAuthError('Failed to fetch')).toBe(AUTH_MESSAGES.network);
    expect(friendlyAuthError(null)).toBe(AUTH_MESSAGES.generic);
    for (const message of Object.values(AUTH_MESSAGES)) {
      expect(message.length).toBeLessThan(90);
      expect(message).not.toMatch(/invalid|unauthori[sz]ed|forbidden|credential/i);
    }
  });
});
