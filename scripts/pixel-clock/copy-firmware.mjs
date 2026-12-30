// Copies the real PixelOS (code.py, pixelos/, apps/) from the Pixel Clock repo into public/pixelos/firmware
// so the browser can run it with Pyodide, and writes public/pixelos/manifest.json.
//
//   node scripts/pixel-clock/copy-firmware.mjs [path/to/bohdi-pixel-clock]
// (or a path straight to the firmware folder)
//
// Only .py source files are copied: no settings.toml (Wi-Fi), no course files, no answer keys.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { findFirmware, site } from './paths.mjs';

const firmware = findFirmware(process.argv[2]);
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
// The simulator's synthio: webfakes.py plays the sounds with it.
const synthio = join(firmware, 'sim/fake_synthio.py');
if (existsSync(synthio)) {
  copyFileSync(synthio, join(site, 'public/pixelos/fake_synthio.py'));
  hash.update(readFileSync(synthio));
}
hash.update(readFileSync(join(site, 'public/pixelos/webfakes.py')));      // (its URL carries the version too)
const version = hash.digest('hex').slice(0, 12);
writeFileSync(join(site, 'public/pixelos/manifest.json'), JSON.stringify({ version, files }, null, 1) + '\n');
console.log(`copied ${files.length} files, version ${version}`);
