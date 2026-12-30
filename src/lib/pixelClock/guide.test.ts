import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDE, KEYS, SHOTS, countRows, iconFor, jobsOf, markParts, picturesFor, playHref, searchGuide, usualJob } from './guide';
import { loudestVoice } from './runtime';

const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/pixelos/manifest.json'), 'utf8')) as { files: string[] };
const rows = GUIDE.sections.flatMap((s) => s.groups.flatMap((g) => g.rows));
const found = (query: string) => searchGuide(query).flatMap(({ section, groups }) => groups.flatMap((g) => g.rows.map((r) => `${section.id}: ${r.does}`)));

describe('the guide', () => {
  it('has a section for every app that PLAY runs', () => {
    const apps = manifest.files.flatMap((f) => f.match(/^apps\/(\w+)\.py$/)?.[1] ?? []).filter((name) => name !== '__init__');
    expect(apps).toContain('synth');
    for (const app of apps) expect(GUIDE.sections.map((s) => s.app), app).toContain(app);
  });

  it('starts with the quick start and has all the places', () => {
    expect(GUIDE.sections[0].id).toBe('quick-start');
    expect(GUIDE.sections[0].groups[0].rows).toHaveLength(6);
    expect(GUIDE.sections.map((s) => s.id)).toEqual(expect.arrayContaining(['controller', 'big-buttons', 'menu', 'clock', 'alarm', 'settings', 'make-app', 'stuck']));
    expect(GUIDE.whatsNew.map((n) => n.date)).toContain('2026-12-29');
  });

  it('only uses real buttons', () => {
    for (const row of rows) for (const key of row.keys ?? []) expect(KEYS).toContain(key);
  });

  it('is safe for a public site', () => {
    const text = JSON.stringify({ GUIDE, SHOTS });
    expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+|https?:\/\/|\S+@\S+\.\S+|\/Users\/|~\/|SSID/i);
  });

  it('has its pictures on disk, and an icon for when one is missing', () => {
    for (const shot of SHOTS) expect(existsSync(resolve(process.cwd(), `public${shot.src}`)), shot.src).toBe(true);
    const snake = GUIDE.sections.find((s) => s.id === 'snake')!;
    expect(picturesFor(snake, [])).toEqual({ main: [], more: [] });
    expect(iconFor('snake')).toHaveLength(16);
    expect(iconFor('pause')).toBeNull();
  });

  it('links to PLAY, but not for things you cannot open', () => {
    const href = (id: string) => playHref(GUIDE.sections.find((s) => s.id === id)!);
    expect(href('snake')).toBe('/pixel-clock/play?app=snake');
    expect(href('alarm')).toBe('/pixel-clock/play?app=clock');
    expect(href('pause')).toBeNull();
    expect(href('make-app')).toBeNull();
  });
});

describe('guide search', () => {
  it('finds what a kid types', () => {
    expect(found('volume').join('\n')).toMatch(/clock: Volume down/);
    expect(found('undo').join('\n')).toMatch(/paint: Undo/);
    expect(found('snooze').join('\n')).toMatch(/alarm: Snooze/);
    expect(found('how do I quit').length).toBeGreaterThan(3);
    expect(found('SNAKE speed').every((r) => r.startsWith('snake:'))).toBe(true);
  });

  it('takes one letter as a button', () => {
    for (const hit of searchGuide('x')) for (const group of hit.groups) for (const row of group.rows) expect(row.keys).toContain('X');
  });

  it('finds nothing for nonsense or nothing, and never breaks on odd input', () => {
    expect(searchGuide('')).toEqual([]);
    expect(searchGuide('  ')).toEqual([]);
    expect(countRows(searchGuide('zebra'))).toBe(0);
    for (const odd of ['(', '1+2', '[a-', '\\', '💡', '+++']) expect(() => { searchGuide(odd); markParts('some text', [odd]); }).not.toThrow();
  });

  it('marks the found words', () => {
    expect(markParts('Undo. Hold it to keep undoing.', ['undo'])).toEqual([
      { text: 'Undo', hit: true }, { text: '. Hold it to keep ', hit: false }, { text: 'undoing', hit: true }, { text: '.', hit: false },
    ]);
  });
});

describe('the drawn controller', () => {
  it('knows a job for every button', () => {
    for (const key of KEYS) expect(jobsOf(key).length, key).toBeGreaterThan(0);
    expect(usualJob('B')).toMatch(/^OK/);
    expect(usualJob('LEFT')).toMatch(/Move/);
    expect(jobsOf('LEFT').map((h) => h.section.id)).toContain('paint');     // (from the d-pad row)
  });
});

describe('sound without an AudioWorklet', () => {
  it('picks the loudest voice of the last step', () => {
    const voice = (hz: number, gain: number) => [0, 1, 0, 0, 256, hz, gain, -1, 0, 0, 0];
    expect(loudestVoice(new Float32Array([1, ...voice(100, 0.9), 2, ...voice(220, 0.25), ...voice(440, 0.5)]))).toEqual({ freq: 440, gain: 0.5 });
    expect(loudestVoice(new Float32Array([0]))).toBeNull();
  });
});
