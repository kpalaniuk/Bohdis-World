// THE GUIDE: data and search for /pixel-clock/guide.
// guide.json, guideShots.json and guideIcons.json are copied from the Pixel Clock repo
// (npm run pixel-clock:sync). Change the words THERE, in docs/guide.json, never here.
import data from './guide.json';
import icons from './guideIcons.json';
import shots from './guideShots.json';

export const KEYS = ['A', 'B', 'X', 'Y', 'L', 'R', 'START', 'SELECT', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'DPAD', 'TILT', '1', '2'] as const;
export type GuideKey = (typeof KEYS)[number];

export interface GuideRow {
  /** Buttons, or a label when the row is about something else ("Eat an apple"). */
  keys?: GuideKey[];
  join?: 'or' | '/' | '+';
  how?: string;
  label?: string;
  does: string;
  find?: string;
  help?: string[][];
}
export interface GuideGroup { when: string; rows: GuideRow[] }
export interface GuideSection {
  id: string;
  title: string;
  icon: string;
  app: string | null;
  blurb: string;
  pictures?: string[];
  groups: GuideGroup[];
  steps?: string[];
  links?: Array<{ href: string; text: string }>;
  tips?: string[];
}
export interface GuideNews { date: string; title: string; items: string[] }
export interface GuideShot { name: string; src: string; app: string; caption: string }

export const GUIDE = data as unknown as { title: string; updated: string; sections: GuideSection[]; whatsNew: GuideNews[] };
export const SHOTS = shots as GuideShot[];
export const NEWS_ID = 'whats-new';

const KEY_NAMES: Partial<Record<GuideKey, string>> = { DPAD: 'D-pad', TILT: 'Tilt the clock', '1': 'Big button 1', '2': 'Big button 2' };
export const keyName = (key: GuideKey) => KEY_NAMES[key] ?? key;

/** "Double tap: Big button 1", for screen readers and for the search. */
export function rowName(row: GuideRow): string {
  if (row.label) return row.label;
  const joint = row.join === '+' ? ' and ' : ' or ';
  const keys = (row.keys ?? []).map(keyName).join(joint) + (row.join === '+' ? ' together' : '');
  return row.how ? `${row.how.toLowerCase()}: ${keys}` : keys;
}

const NOT_PLAYABLE = new Set(['pause', '_my_app']);
/** Opens this section's app in the browser. */
export const playHref = (section: GuideSection) =>
  section.app && !NOT_PLAYABLE.has(section.app) ? `/pixel-clock/play?app=${section.app}` : null;

/** The pictures the guide asks for first, then the rest of that app's pictures. */
export function picturesFor(section: GuideSection, all: GuideShot[] = SHOTS): { main: GuideShot[]; more: GuideShot[] } {
  const wanted = (section.pictures ?? []).flatMap((name) => all.find((shot) => shot.name === name) ?? []);
  const sharesApp = GUIDE.sections.find((s) => s.app === section.app)?.id !== section.id;
  const rest = section.app && !sharesApp ? all.filter((shot) => shot.app === section.app && !usedNames.has(shot.name)) : [];
  return wanted.length ? { main: wanted, more: rest } : { main: rest.slice(0, 4), more: rest.slice(4) };
}
const usedNames = new Set(GUIDE.sections.flatMap((s) => s.pictures ?? []));

export const iconFor = (app: string | null): string[] | null => (app && (icons as Record<string, string[]>)[app]) || null;

const DPAD: readonly GuideKey[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
/** Is this button part of the row? (The d-pad row belongs to all four arrows.) */
export const usesKey = (row: GuideRow, key: GuideKey) =>
  Boolean(row.keys?.includes(key) || (DPAD.includes(key) && row.keys?.includes('DPAD')));

export interface GuideHit { section: GuideSection; groups: GuideGroup[] }

function filterRows(keep: (row: GuideRow, group: GuideGroup, section: GuideSection) => boolean, sections = GUIDE.sections): GuideHit[] {
  return sections.flatMap((section) => {
    const groups = section.groups.flatMap((group) => {
      const rows = group.rows.filter((row) => keep(row, group, section));
      return rows.length ? [{ when: group.when, rows }] : [];
    });
    return groups.length ? [{ section, groups }] : [];
  });
}

const OVERVIEW = new Set(['quick-start', 'controller', 'big-buttons', 'stuck']);
/** Everything one button does, place by place (the overview sections would only say it twice). */
export const jobsOf = (key: GuideKey): GuideHit[] =>
  filterRows((row) => usesKey(row, key), GUIDE.sections.filter((s) => !OVERVIEW.has(s.id)));

/** The usual job of a button, from the overview sections. */
export const usualJob = (key: GuideKey): string | undefined => {
  const rows = GUIDE.sections.filter((s) => s.id === 'quick-start' || s.id === 'controller').flatMap((s) => s.groups.flatMap((g) => g.rows));
  return (rows.find((row) => row.keys?.length === 1 && usesKey(row, key)) ?? rows.find((row) => row.join === '/' && usesKey(row, key)))?.does;
};

const plain = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+]+/g, ' ').trim();
const SKIP = new Set(['the', 'a', 'an', 'to', 'do', 'i', 'how', 'is', 'my', 'it', 'of', 'in', 'on', 'what', 'does', 'button']);

/** The words to look for. A lone letter or number means that button. */
export function searchWords(query: string): string[] {
  const words = plain(query).split(' ').filter(Boolean);
  if (words.length === 1) return words;
  const useful = words.filter((word) => !SKIP.has(word));
  return useful.length ? useful : words;
}

/** Rows where every word matches the start of a word. */
export function searchGuide(query: string): GuideHit[] {
  const words = searchWords(query);
  if (!words.length) return [];
  return filterRows((row, group, section) => {
    const keys = (row.keys ?? []).map((key) => key.toLowerCase());
    const text = ` ${plain([rowName(row), row.does, row.find ?? '', group.when, section.title, ...(row.help ?? []).flat()].join(' '))} `;
    return words.every((word) => (word.length === 1 ? keys.includes(word) : text.includes(` ${word}`)));
  });
}

export const countRows = (hits: GuideHit[]) => hits.reduce((n, hit) => n + hit.groups.reduce((m, group) => m + group.rows.length, 0), 0);

/** Splits text into plain and found parts, to highlight what you searched for. */
export function markParts(text: string, words: string[]): Array<{ text: string; hit: boolean }> {
  const long = words.filter((word) => word.length > 1).map((word) => word.replace(/[^a-z0-9]/g, '\\$&'));
  if (!long.length) return [{ text, hit: false }];
  return text.split(new RegExp(`(\\b(?:${long.join('|')})[a-z0-9]*)`, 'gi'))
    .map((part, i) => ({ text: part, hit: i % 2 === 1 })).filter((part) => part.text);
}
