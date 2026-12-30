// Packs each untouched game from vendor/games-shelf into one small file under public/games-shelf/play, and what they
// share (fonts, look, runtime, sound, effects) into one more. The games page joins the two and opens the result in a
// closed frame, so a game that is already here opens with no network at all.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';
import { hooks } from './hooks.mjs';

const site = fileURLToPath(new URL('../../', import.meta.url));
const vendor = join(site, 'vendor/games-shelf');
const read = (file) => readFileSync(join(vendor, file), 'utf8');
const js = (code) => transformSync(code, { minify: true, target: 'es2020', legalComments: 'none' }).code.trim();
const css = (code) => transformSync(code, { loader: 'css', minify: true, target: ['chrome109', 'safari16'] }).code.trim();
const script = (code) => `<script>${code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')}</script>`;
const font = (name) => readFileSync(join(site, `scripts/games-shelf/fonts/${name}-latin-400-normal.woff2`)).toString('base64');
const NOTICE = '<!-- Adapted from Chogan, (c) 2026 Chogan (choganhq), MIT License: /games-shelf/LICENSE. Fonts: SIL OFL 1.1, /games-shelf/FONTS.txt. Source: /games-shelf/SOURCE.md -->';

const OWN_CHANGES = `## Changed again for Bohdi's World

The files above are kept as they are in vendor/games-shelf of this site's repository. The site serves them packed, with these additions of its own. The rules of every game are the source's.

- Packing: white space and comments are taken out, and each game is one file. Notices are kept. The message each game sent to the page around it at a touch is left out.
- Look: this site's colours and lettering (scripts/games-shelf/site-theme.css).
- Drawing: Mini-Golf, Four in a Row, Bowling, Carrom, Tanks and Block Drop call this site's own drawing for their boards and pieces (scripts/games-shelf/hooks.mjs and kit/art.mjs).
- Effects: the empty calls for sound, flying pieces, shakes and bursts are filled in by this site (scripts/games-shelf/kit), and a two-player game counts the games won while it stays open.
`;

/** Everything between the engine marks is the rules of the game. */
const rules = (html) => html.match(/ENGINE START[\s\S]*?ENGINE END/g)?.join('') ?? '';

export function dress(key, html) {
  const missed = [], before = rules(html);
  for (const [find, put] of hooks[key] ?? []) {
    if (html.split(find).length !== 2) { missed.push(find); continue; }
    html = html.replace(find, () => put);
  }
  if (rules(html) !== before) throw new Error(`${key}: a hook changed the rules of the game`);
  return { html, missed };
}

export function pack(key, html) {
  const dressed = dress(key, html);
  // the two or three lines that name fonts this site does not carry, and the address the frame no longer has
  let page = dressed.html.replaceAll('Vazirmatn', 'VT323').replaceAll('location.search', '(window.EKQ||location.search)');
  const styles = [...page.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const body = page.slice(page.indexOf('<body>') + 6, page.lastIndexOf('</body>'));
  const parts = [...body.matchAll(/<script(?:\s+src="([^"]+)")?>([\s\S]*?)<\/script>/g)].flatMap(([, src, code]) => {
    // the wall's games tell the wall that someone is there; here nobody listens, so that line stays out
    if (!src) return /postMessage\(\{ek:"touch"\}/.test(code) && !/ENGINE START/.test(code) ? [] : [code];
    const file = posix.normalize(posix.join('games', key, src));
    return ['version.js', 'lib/chogan.js'].includes(file) ? [] : [readFileSync(join(vendor, file), 'utf8')];
  });
  const title = page.match(/<title>([^<]*)/)[1];
  return { text: `${NOTICE}<title>${title}</title><style>${css(styles)}</style>\n<!--look-->\n${parts.map((p) => script(js(p))).join('')}`, missed: dressed.missed };
}

export function packShared() {
  const kit = buildSync({ entryPoints: [join(site, 'scripts/games-shelf/kit/kit.mjs')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2020', legalComments: 'none' }).outputFiles[0].text.trim();
  const faces = [['VT323', 'vt323'], ['Press Start 2P', 'press-start-2p']].map(([n, f]) => `@font-face{font-family:"${n}";src:url(data:font/woff2;base64,${font(f)}) format("woff2")}`).join('');
  const base = `<style>${faces}${css(read('lib/chogan.css'))}</style>${script(js(read('lib/early.js')))}`;
  const look = `<style>${css(readFileSync(join(site, 'scripts/games-shelf/site-theme.css'), 'utf8'))}</style></head><body>${script(js(read('version.js')))}${script(js(read('lib/chogan.js').replaceAll('location.search', '(window.EKQ||location.search)')))}${script(kit)}`;
  return `${NOTICE}${base}\n<!--game-->\n${look}`;
}

export function build() {
  const out = join(site, 'public/games-shelf'), keys = readdirSync(join(vendor, 'games')).sort(), versions = {}, missed = [];
  rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'play'), { recursive: true });
  const put = (name, text) => { writeFileSync(join(out, 'play', `${name}.html`), text); versions[name] = createHash('sha256').update(text).digest('hex').slice(0, 10); };
  put('shared', packShared());
  for (const key of keys) { const p = pack(key, read(`games/${key}/index.html`)); put(key, p.text); p.missed.forEach((m) => missed.push(`${key}: ${m.slice(0, 80)}`)); }
  writeFileSync(join(out, 'LICENSE'), read('LICENSE'));
  writeFileSync(join(out, 'SOURCE.md'), `${read('SOURCE.md').trimEnd()}\n\n${OWN_CHANGES}`);
  writeFileSync(join(out, 'FONTS.txt'), readFileSync(join(site, 'scripts/games-shelf/fonts/OFL.txt')));
  writeFileSync(join(site, 'src/lib/gamesShelf/versions.json'), `${JSON.stringify(versions, null, 2)}\n`);
  return { keys, missed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { keys, missed } = build();
  console.log(`games:build: packed ${keys.length} games`); missed.forEach((m) => console.warn(`games:build: art line not found, plain drawing kept: ${m}`));
}
