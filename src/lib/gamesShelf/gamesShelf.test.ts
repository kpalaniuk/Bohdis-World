import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import list from './list.json';
import { gameFileSrc } from './games';
import { gameShelfHeaders } from './headers.mjs';

const root = path.resolve(process.cwd());
const publicRoot = path.join(root, 'public/games-shelf');
const manifest = JSON.parse(readFileSync(path.join(root, 'scripts/games-shelf/manifest.json'), 'utf8')) as { files: { path: string; sha256: string; kind: string }[] };

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(file) : [file];
  });
}

describe('games shelf sync', () => {
  test('copies every listed game and its icon', () => {
    for (const game of list) {
      expect(statSync(path.join(publicRoot, 'games', game.key, 'index.html')).isFile()).toBe(true);
      expect(statSync(path.join(publicRoot, 'games', game.key, 'icon.svg')).isFile()).toBe(true);
    }
    expect(() => statSync(path.join(publicRoot, 'games/petgame'))).toThrow();
    expect(() => statSync(path.join(publicRoot, 'fonts'))).toThrow();
  });

  test('keeps relative game references inside the copied tree', () => {
    for (const game of list) {
      const htmlPath = path.join(publicRoot, 'games', game.key, 'index.html');
      const html = readFileSync(htmlPath, 'utf8');
      for (const match of html.matchAll(/(?:href|src)=["']([^"']+)["']/g)) {
        const target = match[1];
        if (/^(?:[a-z]+:|\/|#)/i.test(target)) continue;
        const clean = target.split(/[?#]/, 1)[0];
        expect(path.normalize(path.join(path.dirname(htmlPath), clean)).startsWith(`${publicRoot}${path.sep}`)).toBe(true);
        expect(statSync(path.normalize(path.join(path.dirname(htmlPath), clean))).isFile()).toBe(true);
      }
    }
  });

  test('has the required licence and matching manifest hashes', () => {
    const license = readFileSync(path.join(publicRoot, 'LICENSE'), 'utf8');
    expect(license).toContain('MIT License');
    expect(license).toContain('Chogan');
    const actual = filesUnder(publicRoot).map((file) => {
      const rel = path.relative(publicRoot, file).split(path.sep).join('/');
      return [rel, createHash('sha256').update(readFileSync(file)).digest('hex')];
    }).sort(([a], [b]) => a.localeCompare(b));
    expect(actual).toEqual(manifest.files.map((file) => [file.path, file.sha256]));
  });

  test('builds restrictive game headers', () => {
    const local = gameShelfHeaders({ vercel: false }).find((rule) => rule.source.includes(':key'))!;
    const production = gameShelfHeaders({ vercel: true }).find((rule) => rule.source.includes(':key'))!;
    const localCsp = local.headers.find((header) => header.key === 'Content-Security-Policy')!.value;
    const productionCsp = production.headers.find((header) => header.key === 'Content-Security-Policy')!.value;
    expect(localCsp).toContain('sandbox allow-scripts');
    expect(localCsp).toContain("connect-src 'none'");
    expect(localCsp).not.toContain('allow-same-origin');
    expect(localCsp).toContain('https://bohdi.palaniuk.net');
    expect(localCsp).toContain('https://bohdis-world.vercel.app');
    expect(localCsp).toContain('http://localhost:*');
    expect(productionCsp).not.toContain('http://localhost:*');
  });

  test('only creates paths for listed games', () => {
    expect(gameFileSrc('fourrow', '2')).toBe('/games-shelf/games/fourrow/index.html?players=2');
    expect(() => gameFileSrc('missing')).toThrow();
    expect(() => gameFileSrc('../missing')).toThrow();
  });
});
