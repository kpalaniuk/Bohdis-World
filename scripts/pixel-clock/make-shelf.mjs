// Part of npm run pixel-clock:sync. Makes what the dashboard needs to draw the clock's own screen:
//   src/lib/pixelClock/shelf.webp    one 64x64 picture per app in a row, 1 pixel per LED (from the guide's pictures)
//   src/lib/pixelClock/ledFont.json  the two letter sets of the clock (from pixelos/font.py)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { site } from './paths.mjs';

/** The order must be SHELF in src/lib/pixelClock/ledFace.ts. */
export const SHELF_SHOTS = ['clock', 'math-climb-play', 'math-race-play', 'snake-play', 'penalty-play', 'paint-play', 'synth-title', 'settings'];

/** A guide picture has 5x5 pixels per LED. The middle one has the color. */
export async function ledsOf(name) {
  const { data, info } = await sharp(join(site, `public/pixel-clock/guide/${name}.webp`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cell = info.width / 64;
  const out = Buffer.alloc(64 * 64 * 3);
  for (let i = 0; i < 64 * 64; i++) {
    const at = (Math.floor((Math.floor(i / 64) + 0.5) * cell) * info.width + Math.floor((i % 64 + 0.5) * cell)) * 3;
    const color = data.subarray(at, at + 3);
    if (Math.max(...color) > 40) color.copy(out, i * 3);          // (a dark LED is a dark grey dot there)
  }
  return out;
}

export function fontOf(source) {
  const font = {};
  for (const [, name, body] of source.matchAll(/^(SMALL|BIG)_SRC = \{([\s\S]*?)^\}/gm)) {
    font[name] = Object.fromEntries([...body.matchAll(/"(.)": "([01 ]+)"/gu)].map(([, letter, rows]) => [letter, rows]));
  }
  return font;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').at(-1))) {
  const strip = await Promise.all(SHELF_SHOTS.map(async (name, i) => ({ input: await ledsOf(name), raw: { width: 64, height: 64, channels: 3 }, left: i * 64, top: 0 })));
  const picture = await sharp({ create: { width: 64 * SHELF_SHOTS.length, height: 64, channels: 3, background: '#000' } }).composite(strip).webp({ lossless: true, effort: 6 }).toBuffer();
  writeFileSync(join(site, 'src/lib/pixelClock/shelf.webp'), picture);
  const font = JSON.stringify(fontOf(readFileSync(join(site, 'public/pixelos/firmware/pixelos/font.py'), 'utf8')));
  writeFileSync(join(site, 'src/lib/pixelClock/ledFont.json'), `${font}\n`);
  console.log(`shelf.webp ${picture.length} bytes, ledFont.json ${font.length} bytes`);
}
