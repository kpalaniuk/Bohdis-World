// What the real clock shows, drawn the same way: 64x64 colors for LedPainter. The clock face is a copy of
// draw() in the clock's apps/clock.py and a message is Card in pixelos/remote.py, with the clock's own letters.
import { alarmText, type ClockSettings } from './clock';
import font from './ledFont.json';
import { SIZE } from './leds';

export type Leds = Uint32Array;
type Letters = Record<string, string>;
const SMALL = font.SMALL as Letters;
const BIG = font.BIG as Letters;

/** The pictures in shelf.webp, from left to right (scripts/pixel-clock/make-shelf.mjs). */
export const SHELF = ['clock', 'math_climb', 'math_race', 'snake', 'penalty', 'paint', 'synth', 'settings'] as const;

const rowsOf = (letters: Letters, ch: string) => (letters[ch] ?? letters[ch.toUpperCase()] ?? letters['?']).split(' ');
const widthOf = (text: string, letters: Letters, scale = 1) => [...text].reduce((w, ch) => w + (rowsOf(letters, ch)[0].length + 1) * scale, 0) - (text ? scale : 0);

export const blank = (): Leds => new Uint32Array(SIZE * SIZE);

function rect(leds: Leds, x: number, y: number, w: number, h: number, color: number) {
  for (let yy = Math.max(0, y); yy < Math.min(SIZE, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(SIZE, x + w); xx++) leds[yy * SIZE + xx] = color;
}

function text(leds: Leds, words: string, x: number, y: number, color: number, { letters = SMALL, scale = 1, align = 'left' }: { letters?: Letters; scale?: number; align?: 'left' | 'center' | 'right' } = {}) {
  const w = widthOf(words, letters, scale);
  if (align === 'center') x -= Math.floor(w / 2);
  if (align === 'right') x -= w;
  for (const ch of words) {
    const rows = rowsOf(letters, ch);
    rows.forEach((row, dy) => [...row].forEach((bit, dx) => { if (bit === '1') rect(leds, x + dx * scale, y + dy * scale, scale, scale, color); }));
    x += (rows[0].length + 1) * scale;
  }
}

const dim = (color: number, level: number) => [16, 8, 0].reduce((out, shift) => out | Math.floor(((color >> shift) & 255) * level) << shift, 0);
const GREY = 0xc0c0c0;

export interface Face { set: Partial<ClockSettings>; at: Date; ringing?: boolean; snoozing?: boolean; blink?: boolean }

export function clockFace({ set, at, ringing = false, snoozing = false, blink = true }: Face): Leds {
  const leds = blank();
  const is12 = set.hour12 !== false;
  const h = at.getHours();
  const time = `${is12 ? h % 12 || 12 : h}:${String(at.getMinutes()).padStart(2, '0')}`;
  const scale = widthOf(time, BIG, 3) <= 62 ? 3 : 2;
  const y = scale === 3 ? 9 : 12;
  const flash = ringing && blink && Math.floor(at.getMilliseconds() / 250) % 2 === 1;
  const digit = flash ? 0xff3000 : set.digit_color ?? 0x0060ff;
  const x = 32 - Math.floor(widthOf(time, BIG, scale) / 2);
  if (is12) text(leds, h < 12 ? 'AM' : 'PM', 63, 1, GREY, { align: 'right' });
  text(leds, time, x, y, digit, { letters: BIG, scale });
  if (blink && at.getSeconds() % 2 === 1) {          // the colon goes dim, the digits don't move
    const cx = x + widthOf(time.split(':')[0], BIG, scale) + scale;
    rect(leds, cx, y, scale, 7 * scale, 0);
    for (const row of [2, 4]) rect(leds, cx, y + row * scale, scale, scale, dim(digit, 0.3));
  }
  if (ringing) {
    text(leds, 'WAKE UP!', 32, 37, 0xff8000, { align: 'center' });
    text(leds, '1=SNOOZE', 1, 58, GREY);
    text(leds, '2=OFF', 63, 58, GREY, { align: 'right' });
    return leds;
  }
  rect(leds, 14, 36, 36, 1, GREY & 0xff);
  text(leds, (set.name ?? '').slice(0, 10), 32, 44, set.name_color ?? 0xff8000, { letters: BIG, align: 'center' });
  if (snoozing) {
    text(leds, 'SNOOZE', 1, 58, GREY);
    text(leds, '2=OFF', 63, 58, GREY, { align: 'right' });
  } else if (set.alarm_on) text(leds, `ALARM ${alarmText(set)}`, 32, 58, GREY, { align: 'center' });
  return leds;
}

function wrap(words: string, letters: Letters): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of words.split(' ').filter(Boolean)) {
    if (line && widthOf(`${line} ${word}`, letters) <= 62) { line += ` ${word}`; continue; }
    if (line) lines.push(line);
    while (widthOf(word, letters) > 62) {
      let n = word.length;
      while (widthOf(word.slice(0, n), letters) > 62) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  return line ? [...lines, line] : lines;
}

/** A message on the clock (or just some words). */
export function wordsFace(words: string, { color = 0xffffff, foot = '' }: { color?: number; foot?: string } = {}): Leds {
  const leds = blank();
  let lines = wrap(words, BIG);
  const big = lines.length <= 5;
  if (!big) lines = wrap(words, SMALL).slice(0, 7);
  const gap = big ? 9 : 7;
  const y = Math.max(1, 28 - Math.floor((gap * lines.length) / 2));
  lines.forEach((line, n) => text(leds, line, 32, y + n * gap, color, { letters: big ? BIG : SMALL, align: 'center' }));
  if (foot) text(leds, foot, 32, 59, 0x909090, { align: 'center' });
  return leds;
}

/** Nobody home: Z z z, one more every step. */
export function sleepFace(step: number): Leds {
  const leds = blank();
  [{ x: 14, y: 38, s: 1 }, { x: 24, y: 24, s: 2 }, { x: 40, y: 6, s: 3 }].slice(0, 1 + (step % 3)).forEach(({ x, y, s }) => text(leds, 'Z', x, y, 0x29adff, { letters: BIG, scale: s }));
  return leds;
}

/** No power: only a tiny plug that asks for help. */
export function offFace(on: boolean): Leds {
  const leds = blank();
  if (!on) return leds;
  const c = 0x7a1010;
  rect(leds, 27, 22, 2, 6, c); rect(leds, 35, 22, 2, 6, c); rect(leds, 24, 28, 16, 8, c); rect(leds, 27, 36, 10, 3, c); rect(leds, 31, 39, 2, 8, c);
  return leds;
}

/** Cuts one app's picture out of the pixels of shelf.webp. */
export function shelfFace(strip: { data: Uint8ClampedArray; width: number }, app: string): Leds | null {
  const n = SHELF.indexOf(app as (typeof SHELF)[number]);
  if (n < 0) return null;
  return Uint32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const at = (Math.floor(i / SIZE) * strip.width + n * SIZE + (i % SIZE)) * 4;
    return strip.data[at] << 16 | strip.data[at + 1] << 8 | strip.data[at + 2];
  });
}
