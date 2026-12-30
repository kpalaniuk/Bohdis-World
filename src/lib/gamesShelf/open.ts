import versions from './versions.json';
import { gameByKey } from './games';

const packs = versions as Record<string, string>;
const waiting = new Map<string, Promise<string>>();
const here = new Map<string, string>();

/** The address of a packed game (or of `shared`, what all games have in common). It changes with the content, so a browser may keep it for good. */
export function packSrc(name: string) {
  if (!packs[name] || (name !== 'shared' && !gameByKey.has(name))) throw new Error(`Unknown game: ${name}`);
  return `/games-shelf/play/${name}.html?v=${packs[name]}`;
}

function load(name: string) {
  let job = waiting.get(name);
  if (!job) {
    job = fetch(packSrc(name)).then(async (response) => {
      if (!response.ok) throw new Error(`${name}: ${response.status}`);
      const text = await response.text();
      here.set(name, text);
      return text;
    });
    // a failed try is forgotten, so the next one asks again
    job.catch(() => waiting.delete(name));
    waiting.set(name, job);
  }
  return job;
}

/** Brings a game here ahead of time. Quiet when it fails: opening the game asks again. */
export function warm(key: string) {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (net?.saveData) return;
  load('shared').then(() => load(key)).catch(() => {});
}

export const bring = (key: string) => Promise.all([load('shared'), load(key)]);

// The game may run its own inline code and draw; it can reach no address at all, this site's included.
const RULES = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** The whole page of a game as text, or null while its two parts are not here yet. */
export function gameDocument(key: string, options: { players?: '1' | '2'; sound: boolean }) {
  const shared = here.get('shared');
  const game = here.get(key);
  if (!shared || !game) return null;
  return join(shared, game, options);
}

export function join(shared: string, game: string, { players, sound }: { players?: '1' | '2'; sound: boolean }) {
  const [base, look] = shared.split('<!--game-->');
  const [styles, scripts] = game.split('<!--look-->');
  const query = `?${players ? `players=${players}&` : ''}sound=${sound ? 1 : 0}`;
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${RULES}"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><script>window.EKQ=${JSON.stringify(query)}</script>${base}${styles}${look}${scripts}</body></html>`;
}
