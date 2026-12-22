import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);

describe('PixelOS browser port (webfakes.py)', () => {
  it.skipIf(!python)('boots the real firmware and runs every app with plain Python', () => {
    const run = spawnSync(python!, [resolve(process.cwd(), 'scripts/pixel-clock/webfakes_check.py')], { encoding: 'utf8', timeout: 60_000 });
    const summary = run.stdout.trim().split('\n').pop() || '{}';
    expect(JSON.parse(summary), run.stderr.slice(-2000)).toMatchObject({ failed: [] });
    expect(run.status).toBe(0);
  });

  it('ships the firmware files listed in the manifest, with no Wi-Fi settings', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/pixelos/manifest.json'), 'utf8'));
    expect(manifest.files).toEqual(expect.arrayContaining([
      'code.py', 'pixelos/kernel.py', 'apps/_my_app.py', 'apps/math_climb.py', 'apps/math_race.py',
      'apps/snake.py', 'apps/penalty.py', 'apps/paint.py', 'apps/clock.py',
    ]));
    expect(manifest.files.some((f: string) => /settings\.toml|secrets/.test(f))).toBe(false);
    for (const file of manifest.files) {
      const text = readFileSync(resolve(process.cwd(), 'public/pixelos/firmware', file), 'utf8');
      expect(text, file).not.toMatch(/CIRCUITPY_WIFI_PASSWORD\s*=\s*"/);
    }
  });
});
