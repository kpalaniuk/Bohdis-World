import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** PixelOS as it is in public/pixelos. `hash` is made the way copy-firmware.mjs makes the manifest's version. */
export function readPixelOS(dir = join(process.cwd(), 'public/pixelos')): { version: string; hash: string; files: Record<string, string> } {
  const read = (path: string) => readFileSync(join(dir, path), 'utf8');
  const manifest = JSON.parse(read('manifest.json')) as { version: string; files: string[] };
  const hash = createHash('sha256');
  const files: Record<string, string> = {};
  for (const path of manifest.files) {
    files[`firmware/${path}`] = read(`firmware/${path}`);
    hash.update(path).update(files[`firmware/${path}`]);
  }
  for (const name of ['fake_synthio.py', 'webfakes.py']) {
    if (!existsSync(join(dir, name))) continue;
    files[name] = read(name);
    hash.update(files[name]);
  }
  return { version: manifest.version, hash: hash.digest('hex').slice(0, 12), files };
}
