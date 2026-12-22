// Copies the real PixelOS (code.py, pixelos/, apps/) from the Pixel Clock repo into public/pixelos/firmware
// so the browser can run it with Pyodide, and writes public/pixelos/manifest.json.
//
//   node scripts/pixel-clock/copy-firmware.mjs [path/to/bohdi-pixel-clock]
//
// Only .py source files are copied: no settings.toml (Wi-Fi), no course files, no answer keys.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const repo = resolve(process.argv[2] || join(homedir(), 'dev/bohdi-pixel-clock'));
const firmware = join(repo, 'firmware');
if (!existsSync(join(firmware, 'code.py'))) throw new Error(`No PixelOS at ${firmware}`);
const site = resolve(new URL('../..', import.meta.url).pathname);
const out = join(site, 'public/pixelos/firmware');
rmSync(out, { recursive: true, force: true });

const files = ['code.py'];
for (const dir of ['pixelos', 'apps']) {
  for (const name of readdirSync(join(firmware, dir)).sort()) {
    if (name.endsWith('.py') && !name.startsWith('.')) files.push(`${dir}/${name}`);
  }
}
const hash = createHash('sha256');
for (const file of files) {
  const text = readFileSync(join(firmware, file), 'utf8');
  if (/CIRCUITPY_WIFI_PASSWORD\s*=\s*"/.test(text)) throw new Error(`${file} looks like it holds a Wi-Fi password`);
  mkdirSync(join(out, file, '..'), { recursive: true });
  copyFileSync(join(firmware, file), join(out, file));
  hash.update(file).update(text);
}
const version = hash.digest('hex').slice(0, 12);
writeFileSync(join(site, 'public/pixelos/manifest.json'), JSON.stringify({ version, files }, null, 1) + '\n');
console.log(`copied ${files.length} files, version ${version}`);
