// The real clock, seen from the website: shapes and checks shared by the pages and the API.
// The contract with the bridge is firmware/docs/CLOUD.md in the Pixel Clock repo.

export const MAX_CODE = 30_000;
export const MAX_SAVED_APPS = 12;
export const MAX_CLOCK_APPS = 6;
export const SAY_MAX = 60;

export const JOB_KINDS = ['set', 'open', 'say', 'check', 'install', 'remove'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export type JobState = 'queued' | 'sent' | 'running' | 'waiting' | 'needs_dad' | 'done' | 'failed' | 'expired';
export const OPEN_STATES: readonly JobState[] = ['queued', 'sent', 'running', 'waiting'];
export const isOpen = (job: Pick<ClockJob, 'state'>) => OPEN_STATES.includes(job.state);

export interface JobCheck { name: string; ok: boolean | null; info: string }
export interface JobResult { message: string; line?: number; checks: JobCheck[] }
export interface ClockJob {
  id: string;
  kind: JobKind | 'pair';
  state: JobState;
  slug: string | null;
  codeHash: string | null;
  result: JobResult | null;
  createdAt: string;
  updatedAt: string;
}

/** The colors the clock's own SETTINGS app offers. */
export const COLORS: ReadonlyArray<{ value: number; name: string }> = [
  { value: 0x0060ff, name: 'BLUE' }, { value: 0x00e436, name: 'GREEN' }, { value: 0xff2020, name: 'RED' }, { value: 0xffa300, name: 'ORANGE' },
  { value: 0xff77a8, name: 'PINK' }, { value: 0xffffff, name: 'WHITE' }, { value: 0x29adff, name: 'SKY' }, { value: 0xffec27, name: 'YELLOW' },
];

export interface ClockSettings {
  brightness: number; night_mode: boolean; alarm_on: boolean; alarm_hour: number; alarm_min: number;
  volume: number; hour12: boolean; name: string; digit_color: number; name_color: number;
}

const whole = (min: number, max: number) => (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const yesNo = (v: unknown) => typeof v === 'boolean';
const color = (v: unknown) => COLORS.some((c) => c.value === v);
const SETTING_OK: Record<keyof ClockSettings, (v: unknown) => boolean> = {
  brightness: whole(1, 5), night_mode: yesNo, alarm_on: yesNo, alarm_hour: whole(0, 23), alarm_min: whole(0, 59),
  volume: whole(0, 5), hour12: yesNo, name: (v) => typeof v === 'string' && /^[A-Z0-9 ]{0,10}$/.test(v), digit_color: color, name_color: color,
};
const settingKeys = Object.keys(SETTING_OK) as Array<keyof ClockSettings>;

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Every setting must be known and allowed, else null. */
export function cleanSettings(value: unknown): Partial<ClockSettings> | null {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (!entries.length || !entries.every(([key, v]) => Object.hasOwn(SETTING_OK, key) && SETTING_OK[key as keyof ClockSettings](v))) return null;
  return Object.fromEntries(entries) as Partial<ClockSettings>;
}

/** Only the letters the clock can draw, in capitals. */
export function sayText(value: string): string {
  return value.replace(/[‘’]/g, "'").toUpperCase().replace(/[^A-Z0-9 .,:!?\-+=/()'#%*&@<>]/g, ' ').replace(/ +/g, ' ').trimStart().slice(0, SAY_MAX);
}

export const validSlug = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9_]{0,15}$/.test(value);
export const validTitle = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9 !-]{0,15}$/.test(value);

/** "Cool Game 2!" -> "cool_game_2" (the file on the clock is apps/my_cool_game_2.py). */
export function slugFor(title: string, taken: readonly string[] = []): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 13).replace(/_+$/, '') || 'app';
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}_${n}`;
  return slug;
}

/** Plain \n line ends. Null when it is empty, too long, or holds characters no Python file should have. */
export function cleanCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.replace(/\r\n?/g, '\n');
  if (!code.trim() || code.length > MAX_CODE || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(code)) return null;
  // Half an emoji can't be saved as UTF-8.
  return /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(code) ? null : code;
}

export type CleanJob = { payload: Record<string, unknown>; code?: string } | { error: string };

export function cleanJob(kind: JobKind, value: unknown): CleanJob {
  if (!isObject(value)) return { error: 'Invalid request' };
  if (kind === 'set') {
    const set = cleanSettings(value);
    return set ? { payload: { ...set } } : { error: "The clock can't use that setting." };
  }
  if (kind === 'open') {
    if (typeof value.app !== 'string' || !/^[a-z][a-z0-9_]{0,23}$/.test(value.app)) return { error: "That app isn't there." };
    return { payload: { app: value.app, ...(value.force === true ? { force: true } : {}) } };
  }
  if (kind === 'say') {
    const text = typeof value.text === 'string' && value.text.length <= 300 ? sayText(value.text).trim() : '';
    if (!text) return { error: 'Type a message first.' };
    return { payload: { text, secs: whole(3, 60)(value.secs) ? value.secs : 10 } };
  }
  if (!validSlug(value.slug)) return { error: "That app name doesn't work." };
  if (kind === 'remove') return { payload: { slug: value.slug } };
  const code = cleanCode(value.code);
  if (!code) return { error: `Your code is empty, too long (${MAX_CODE.toLocaleString('en-US')} characters max), or has a strange character in it.` };
  if (kind === 'check') return { payload: { slug: value.slug, code }, code };
  if (!validTitle(value.title)) return { error: 'Give your app a name: 1 to 16 letters or numbers.' };
  return { payload: { slug: value.slug, title: value.title, code }, code };
}

// ---- what the bridge tells us ----
export interface ClockStatus {
  online: boolean;
  v: string;
  app: string;
  state: string;
  /** Somebody is in the middle of a game or a drawing (also while it is paused). */
  busy: boolean;
  /** The clock froze and started again without his own apps. */
  safe: boolean;
  apps: Array<[string, string]>;
  ringing: boolean;
  snoozing: boolean;
  pads: [boolean, boolean];
  up: number;
  mem: number;
  set: Partial<ClockSettings>;
  high: Record<string, Record<string, number>>;
}
export interface ClockManifest {
  release: string;
  releasedAt: string;
  checkedAt: string;
  files: Array<{ path: string; sha256: string; ok: boolean }>;
  myApps: Array<{ slug: string; sha256: string }>;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const sha = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const word = (v: unknown): v is string => typeof v === 'string' && /^[a-z_][a-z0-9_]{0,31}$/.test(v);

/** Keeps only what we know, whatever the bridge sends. */
export function cleanStatus(value: unknown): ClockStatus | null {
  if (!isObject(value)) return null;
  const set: Record<string, unknown> = {};
  if (isObject(value.set)) {
    for (const key of settingKeys) {
      const v = value.set[key];
      // Colors and names picked on the clock itself can be ones we don't offer.
      const known = key === 'digit_color' || key === 'name_color' ? whole(0, 0xffffff)(v) : key === 'name' ? typeof v === 'string' && v.length <= 10 : SETTING_OK[key](v);
      if (known) set[key] = v;
    }
  }
  const high: ClockStatus['high'] = {};
  for (const [app, scores] of Object.entries(isObject(value.high) ? value.high : {}).slice(0, 40)) {
    if (!word(app) || !isObject(scores)) continue;
    high[app] = Object.fromEntries(Object.entries(scores).slice(0, 8).filter(([key, v]) => word(key) && typeof v === 'number' && Number.isFinite(v))) as Record<string, number>;
  }
  const pads = list(value.pads, 2);
  return {
    online: value.online === true,
    v: str(value.v, 40), app: word(value.app) ? value.app : '', state: str(value.state, 20),
    busy: typeof value.busy === 'boolean' ? value.busy : value.state === 'play', safe: value.safe === true,
    apps: list(value.apps, 40).flatMap((a) => (Array.isArray(a) && word(a[0]) ? [[a[0], str(a[1], 24)] as [string, string]] : [])),
    ringing: value.ringing === true, snoozing: value.snoozing === true, pads: [Boolean(pads[0]), Boolean(pads[1])],
    up: num(value.up), mem: num(value.mem), set: set as Partial<ClockSettings>, high,
  };
}

export function cleanManifest(value: unknown): ClockManifest | null {
  if (!isObject(value)) return null;
  return {
    release: str(value.release, 40), releasedAt: str(value.releasedAt, 40), checkedAt: str(value.checkedAt, 40),
    files: list(value.files, 200).flatMap((f) => (isObject(f) && typeof f.path === 'string' && sha(f.sha256) ? [{ path: f.path.slice(0, 80), sha256: f.sha256, ok: f.ok === true }] : [])),
    myApps: list(value.myApps, 20).flatMap((a) => (isObject(a) && validSlug(a.slug) && sha(a.sha256) ? [{ slug: a.slug, sha256: a.sha256 }] : [])),
  };
}

export function cleanResult(value: unknown): JobResult {
  const from = isObject(value) ? value : {};
  return {
    message: str(from.message, 400),
    ...(whole(1, MAX_CODE)(from.line) ? { line: from.line as number } : {}),
    checks: list(from.checks, 30).flatMap((c) => (isObject(c) ? [{ name: str(c.name, 60), ok: typeof c.ok === 'boolean' ? c.ok : null, info: str(c.info, 300) }] : [])),
  };
}

// ---- what GET /api/clock answers ----
export interface ClockView {
  paired: boolean;
  /** Not paired: is there a clock to pair, and does the bridge answer? */
  canPair: boolean;
  takenByOther: boolean;
  bridgeOnline: boolean;
  /** Why his newest pair code did not reach the clock's screen. */
  pairError: string | null;
  lastSeenAt: string | null;
  status: ClockStatus | null;
  manifest: ClockManifest | null;
  apps: Array<{ slug: string; title: string; codeHash: string; updatedAt: string }>;
  jobs: ClockJob[];
}

export type Mood = 'bridge-off' | 'clock-off' | 'ringing' | 'snoozing' | 'playing' | 'ok';
export function moodOf(view: ClockView): Mood {
  if (!view.bridgeOnline) return 'bridge-off';
  if (!view.status?.online) return 'clock-off';
  if (view.status.ringing) return 'ringing';
  if (view.status.snoozing) return 'snoozing';
  return view.status.busy ? 'playing' : 'ok';
}

export type Verdict = 'none' | 'working' | 'ok' | 'dad' | 'no' | 'late';
/** The newest CHECK of exactly this code. Any change to the code means: check again. */
export function verdictFor(jobs: readonly ClockJob[], slug: string, codeHash: string | null): { verdict: Verdict; job: ClockJob | null } {
  const job = codeHash ? jobs.find((j) => j.kind === 'check' && j.slug === slug && j.codeHash === codeHash) ?? null : null;
  if (!job) return { verdict: 'none', job: null };
  const verdict: Verdict = isOpen(job) ? 'working' : job.state === 'done' ? 'ok' : job.state === 'needs_dad' ? 'dad' : job.state === 'expired' ? 'late' : 'no';
  return { verdict, job };
}

/** What Dad has to look at: every reason the check found, one per line. */
export function dadReasons(job: Pick<ClockJob, 'result'>): string {
  const all = job.result?.checks.find((c) => c.name === 'Dad has to look')?.info;
  return all ? all.replaceAll(' / ', '\n') : job.result?.message ?? '';
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const [n, unit] = s < 3600 ? [Math.floor(s / 60), 'minute'] : s < 86400 ? [Math.floor(s / 3600), 'hour'] : [Math.floor(s / 86400), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

export function alarmText(set: Partial<ClockSettings>): string {
  const h = set.alarm_hour ?? 7;
  const m = String(set.alarm_min ?? 0).padStart(2, '0');
  return set.hour12 === false ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
