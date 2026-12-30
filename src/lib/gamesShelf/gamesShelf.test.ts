import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { dress, pack, packShared } from '../../../scripts/games-shelf/build.mjs';
import { hooks } from '../../../scripts/games-shelf/hooks.mjs';
import list from './list.json';
import versions from './versions.json';
import { gameShelfHeaders } from './headers.mjs';
import { join, packSrc } from './open';
import { scenes } from './scenes.mjs';

const root = path.resolve(process.cwd());
const vendor = path.join(root, 'vendor/games-shelf');
const served = path.join(root, 'public/games-shelf');
const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const original = (key: string) => readFileSync(path.join(vendor, 'games', key, 'index.html'), 'utf8');
const packed = (name: string) => readFileSync(path.join(served, 'play', `${name}.html`), 'utf8');
const manifest = JSON.parse(readFileSync(path.join(root, 'scripts/games-shelf/manifest.json'), 'utf8')) as { files: { path: string; sha256: string }[] };

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(file) : [file];
  });
}

describe('games shelf: the originals', () => {
  test('are the copied files, untouched', () => {
    const actual = filesUnder(vendor)
      .map((file) => [path.relative(vendor, file).split(path.sep).join('/'), sha(readFileSync(file))])
      .sort(([a], [b]) => a.localeCompare(b));
    expect(actual).toEqual(manifest.files.map((file) => [file.path, file.sha256]));
  });

  test('hold every listed game and leave out what is not offered', () => {
    expect(readdirSync(path.join(vendor, 'games')).sort()).toEqual(list.map((game) => game.key).sort());
    expect(() => statSync(path.join(vendor, 'games/petgame'))).toThrow();
  });
});

describe('games shelf: what the site serves', () => {
  test('is exactly what the build makes from the originals', () => {
    expect(packed('shared')).toBe(packShared());
    for (const { key } of list) expect(packed(key), key).toBe(pack(key, original(key)).text);
    for (const [name, version] of Object.entries(versions)) expect(sha(packed(name)).startsWith(version), name).toBe(true);
    expect(filesUnder(served).length).toBe(list.length + 4); // the games, the shared part, LICENSE, SOURCE.md, FONTS.txt
  });

  test('finds the place for every line of art, and never touches the rules of a game', () => {
    for (const key of Object.keys(hooks)) expect(dress(key, original(key)).missed, key).toEqual([]);
    expect(() => dress('minigolf', '/* ENGINE START */ if (r.splash) /* ENGINE END */')).not.toThrow();
  });

  test('carries the notices', () => {
    const license = readFileSync(path.join(served, 'LICENSE'), 'utf8');
    expect(license).toContain('MIT License');
    expect(license).toContain('Chogan');
    expect(readFileSync(path.join(served, 'FONTS.txt'), 'utf8').match(/SIL OPEN FONT LICENSE/g)?.length).toBe(2);
    expect(readFileSync(path.join(served, 'SOURCE.md'), 'utf8')).toContain("Changed again for Bohdi's World");
    for (const name of Object.keys(versions)) expect(packed(name)).toMatch(/^<!-- Adapted from Chogan, \(c\) 2026 Chogan \(choganhq\), MIT License/);
  });

  test('makes whole pages that load nothing and reach nothing', () => {
    for (const { key } of list) {
      const page = join(packed('shared'), packed(key), { players: '1', sound: false });
      expect(page).toContain('window.EKQ="?players=1&sound=0"');
      expect(page).toContain("default-src 'none'");
      expect(page).toContain("connect-src 'none'");
      expect(page).not.toMatch(/<(?:link|img|iframe)\b|<script[^>]+src=|@import/);
      expect(page).not.toMatch(/fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|new\s+Worker|importScripts/);
      expect(page).not.toContain('postMessage');
      expect(page.match(/https?:\/\/(?!www\.w3\.org|github\.com\/choganhq|database\.lichess\.org)[^\s"'`<>)]+/g), key).toBeNull();
      expect(page.match(/<script>/g)?.length).toBe(page.match(/<\/script>/g)?.length);
    }
  });

  test('stays small', () => {
    for (const { key } of list) expect(packed(key).length, key).toBeLessThan(260_000);
    expect(packed('shared').length).toBeLessThan(110_000);
  });
});

describe('games shelf: the site around it', () => {
  test('gives a packed file opened by itself no rights', () => {
    const headers = Object.fromEntries(gameShelfHeaders()[0].headers.map((h) => [h.key, h.value]));
    expect(headers['Content-Security-Policy']).toBe("sandbox; default-src 'none'; frame-ancestors 'none'");
    expect(headers['Cache-Control']).toContain('immutable');
  });

  test('has an address and a picture for listed games only', () => {
    expect(packSrc('fourrow')).toBe(`/games-shelf/play/fourrow.html?v=${versions.fourrow}`);
    expect(() => packSrc('missing')).toThrow();
    expect(() => packSrc('../missing')).toThrow();
    for (const { key } of list) expect(Object.keys(scenes)).toContain(key);
  });
});
