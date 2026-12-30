// The dashboard's picture of the clock is drawn like the real one, and the kept files can never be old ones.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPixelOS } from '@/lib/server/pixelos';
import { SHELF_SHOTS, fontOf, ledsOf } from '../../../scripts/pixel-clock/make-shelf.mjs';
import type { ClockSettings } from './clock';
import { SHELF, clockFace, wordsFace } from './ledFace';
import ledFont from './ledFont.json';
import { PYTHON_DIR, bundleUrl } from './pythonFiles';
import { loadPixelOS } from './runtime';

const at = (path: string) => resolve(process.cwd(), path);
const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
const picture = (leds: Iterable<number>) => (Array.from(leds, (c) => (c ? c.toString(16).padStart(6, '0') : '......')).join('').match(/.{384}/g) ?? []);

const FRAME = `
import sys, json
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import webfakes
spec = json.loads(sys.argv[2])
o = webfakes.boot(sys.argv[1] + "/firmware", utc=spec["utc"], tz_offset_s=0, settings=spec["set"])
kernel = webfakes.os_()
if spec.get("say"):
    from pixelos.remote import Card
    card = Card(0, 10, text=spec["say"])
    webfakes.tick(spec["utc"])
    card.draw(kernel.ctx)
    g = kernel.ctx.gfx
    print(json.dumps([g.get(i % 64, i // 64) for i in range(4096)]))
else:
    for i in range(90):
        out = webfakes.tick(spec["utc"] + i / 1000)
    print(json.dumps([out[1][p] for p in out[0]]))
`;
function realClock(spec: { utc: number; set: Partial<ClockSettings>; say?: string }): number[] {
  const run = spawnSync(python!, ['-c', FRAME, at('public/pixelos'), JSON.stringify(spec)], { encoding: 'utf8' });
  const last = run.stdout.trim().split('\n').at(-1) ?? '';
  if (!last.startsWith('[')) throw new Error(run.stderr.slice(-1500));
  return JSON.parse(last);
}

describe('the clock on the dashboard', () => {
  const set: Partial<ClockSettings> = { name: 'BOHDI', digit_color: 0x0060ff, name_color: 0xffa300, hour12: true, alarm_on: true, alarm_hour: 7, alarm_min: 30, night_mode: false, brightness: 5 };
  const cases: Array<[string, Partial<ClockSettings>, number[]]> = [
    ['morning, 12 h', set, [2026, 11, 26, 9, 5, 2]],
    ['four digits, evening, odd second', set, [2026, 11, 26, 20, 48, 13]],
    ['24 h, no alarm, no name', { ...set, hour12: false, alarm_on: false, name: '', digit_color: 0xff2020 }, [2026, 11, 26, 14, 7, 4]],
  ];
  it.skipIf(!python).each(cases)('shows the same LEDs as the real program: %s', (_, settings, [y, mo, d, h, mi, s]) => {
    const local = new Date(y, mo, d, h, mi, s);
    expect(picture(clockFace({ set: settings, at: local }))).toEqual(picture(realClock({ utc: Date.UTC(y, mo, d, h, mi, s) / 1000, set: settings })));
  });
  it.skipIf(!python).each(['HI MOM!', 'DINNER TIME', 'I AM IN MY ROOM AND I WANT TO PLAY SNAKE WITH YOU, OK?'])('shows a message like the real program: %s', (say) => {
    expect(picture(wordsFace(say, { foot: 'ANY BUTTON=OK' }))).toEqual(picture(realClock({ utc: 1.79e9, set, say })));
  });
  it('has the newest letters and pictures (npm run pixel-clock:sync)', async () => {
    expect(ledFont).toEqual(fontOf(readFileSync(at('public/pixelos/firmware/pixelos/font.py'), 'utf8')));
    expect(SHELF_SHOTS).toHaveLength(SHELF.length);
    const strip = await sharp(at('src/lib/pixelClock/shelf.webp')).removeAlpha().raw().toBuffer();
    for (const [n, name] of SHELF_SHOTS.entries()) {
      const leds: Buffer = await ledsOf(name);
      const row = 64 * SHELF.length * 3;
      for (const y of [0, 20, 40, 63]) expect(strip.subarray(y * row + n * 192, y * row + (n + 1) * 192).equals(leds.subarray(y * 192, (y + 1) * 192)), `${name} row ${y}`).toBe(true);
    }
  });
});

describe('kept files', () => {
  afterEach(() => vi.unstubAllGlobals());
  const now = readPixelOS();
  const server = (version: string, bundle: { status: number; body: unknown }) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
      asked.push(`${url}${options?.cache ? ` ${options.cache}` : ''}`);
      if (url === '/pixelos/manifest.json') return Response.json({ version, files: ['code.py'] });
      if (url.startsWith('/pixelos/run/')) return Response.json(bundle.body, { status: bundle.status });
      return new Response(`new ${url}`);
    });
    return asked;
  };

  it('the version is a hash of every PixelOS file, so new software always has a new address', () => {
    expect(now.version, 'run npm run pixel-clock:sync: manifest.json does not fit the files').toBe(now.hash);
    expect(Object.keys(now.files)).toEqual(expect.arrayContaining(['webfakes.py', 'fake_synthio.py', 'firmware/code.py', 'firmware/apps/_my_app.py']));
  });
  it('asks the site which version is on NOW, every time, and takes the bundle of exactly that one', async () => {
    const asked = server('aaaa', { status: 200, body: { version: 'aaaa', files: { 'webfakes.py': 'w', 'firmware/code.py': 'c' } } });
    expect(await loadPixelOS()).toEqual({ 'webfakes.py': 'w', 'firmware/code.py': 'c' });
    await loadPixelOS();
    expect(asked).toEqual(['/pixelos/manifest.json no-cache', bundleUrl('aaaa'), '/pixelos/manifest.json no-cache', bundleUrl('aaaa')]);
  });
  it.each([
    ['of another version', { status: 200, body: { version: 'old', files: { 'webfakes.py': 'old', 'firmware/code.py': 'old' } } }],
    ['that is not there', { status: 404, body: {} }],
    ['with a file missing', { status: 200, body: { version: 'bbbb', files: { 'webfakes.py': 'w' } } }],
  ])('never uses a bundle %s: file by file then', async (_, bundle) => {
    server('bbbb', bundle);
    expect(await loadPixelOS()).toEqual({
      'webfakes.py': 'new /pixelos/webfakes.py?v=bbbb', 'fake_synthio.py': 'new /pixelos/fake_synthio.py?v=bbbb', 'firmware/code.py': 'new /pixelos/firmware/code.py?v=bbbb',
    });
  });
  it('has our small Python in the folder the page asks for', () => {
    const dir = `${at(`public${PYTHON_DIR}`)}/`;
    expect(readdirSync(dir).sort()).toEqual(['pyodide.asm.js', 'pyodide.asm.wasm', 'pyodide.js', 'python_stdlib.zip']);
    expect(brotliDecompressSync(readFileSync(`${dir}pyodide.asm.wasm`)).subarray(0, 4).toString('latin1')).toBe('\0asm');
    expect(brotliDecompressSync(readFileSync(`${dir}python_stdlib.zip`)).subarray(0, 2).toString()).toBe('PK');
  });
});
