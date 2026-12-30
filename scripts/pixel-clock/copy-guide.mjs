// Copies THE GUIDE from the Pixel Clock repo: every word on /pixel-clock/guide comes from there.
//
//   node scripts/pixel-clock/copy-guide.mjs [path/to/bohdi-pixel-clock] [--shots path/to/pictures]
//
//   docs/guide.json            -> src/lib/pixelClock/guide.json (test/parts/guide.py in that repo checks it against the code)
//   shots/index.json + *.png   -> public/pixel-clock/guide/*.webp + src/lib/pixelClock/guideShots.json
//   ICON in apps/*.py          -> src/lib/pixelClock/guideIcons.json (shown when a section has no picture)
//
// Make the pictures in that repo first: python3 tools/shots.py. No pictures there? The ones already here stay.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { findFirmware, site } from './paths.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--shots');
const shotsArg = at >= 0 ? args.splice(at, 2)[1] : null;
const firmware = findFirmware(args[0]);
const lib = join(site, 'src/lib/pixelClock');

const source = join(firmware, 'docs/guide.json');
if (!existsSync(source)) throw new Error(`No guide at ${source}`);
const text = readFileSync(source, 'utf8');
const guide = JSON.parse(text);

// The site is public: stop if something private slipped in.
const PRIVATE = /\d+\.\d+\.\d+\.\d+|https?:\/\/|\S+@\S+\.\S+|\/Users\/|~\/|CIRCUITPY_WIFI|password\s*[:=]/i;
const noPrivate = (value, where) => {
  const found = value.match(PRIVATE);
  if (found) throw new Error(`${where} looks private: "${found[0]}"`);
};
noPrivate(text, 'docs/guide.json');
delete guide.about;
writeFileSync(join(lib, 'guide.json'), JSON.stringify(guide, null, 1) + '\n');

const icons = {};
for (const file of readdirSync(join(firmware, 'apps')).sort()) {
  if (!file.endsWith('.py')) continue;
  const block = readFileSync(join(firmware, 'apps', file), 'utf8').match(/^ {4}ICON = \[[^\n]*\n([\s\S]*?)^ {4}\]/m);
  const rows = block ? [...block[1].matchAll(/^\s*"([0-9A-Fa-f.]{16})"/gm)].map((m) => m[1]) : [];
  if (rows.length === 16) icons[basename(file, '.py')] = rows;
}
writeFileSync(join(lib, 'guideIcons.json'), JSON.stringify(icons, null, 1) + '\n');
console.log(`guide: ${guide.sections.length} sections, ${Object.keys(icons).length} icons`);

const shotsDir = shotsArg ? resolve(shotsArg)
  : ['shots', 'docs/shots', 'tools/shots'].map((d) => join(firmware, d)).find((d) => existsSync(join(d, 'index.json')));
if (!shotsDir) {
  console.log('no pictures found (python3 tools/shots.py makes them): keeping the ones on the site');
  if (!existsSync(join(lib, 'guideShots.json'))) writeFileSync(join(lib, 'guideShots.json'), '[]\n');
} else {
  const index = readFileSync(join(shotsDir, 'index.json'), 'utf8');
  noPrivate(index, 'shots/index.json');
  const out = join(site, 'public/pixel-clock/guide');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const shots = [];
  for (const { file, app, caption } of JSON.parse(index)) {
    const png = join(shotsDir, file);
    if (!/^[\w-]+\.png$/.test(file) || !existsSync(png)) { console.warn(`skipped ${file}`); continue; }
    const name = basename(file, '.png');
    let saved = `${name}.webp`;
    try {
      // Flat colors on black: lossless is sharp AND smaller than lossy here.
      execFileSync('cwebp', ['-quiet', '-lossless', '-m', '6', '-resize', '320', '320', png, '-o', join(out, saved)]);
    } catch {
      saved = file;
      copyFileSync(png, join(out, saved));
    }
    shots.push({ name, src: `/pixel-clock/guide/${saved}`, app, caption });
  }
  writeFileSync(join(lib, 'guideShots.json'), JSON.stringify(shots, null, 1) + '\n');
  console.log(`${shots.length} pictures from ${basename(shotsDir)}`);
}
