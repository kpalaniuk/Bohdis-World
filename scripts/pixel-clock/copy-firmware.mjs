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
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const files = ['code.py', ...(existsSync(join(firmware, 'boot.py')) ? ['boot.py'] : [])];
for (const dir of ['pixelos', 'apps']) {
  for (const name of readdirSync(join(firmware, dir)).sort()) {
    if (name.endsWith('.py') && !name.startsWith('.') && !/^my_/.test(name)) files.push(`${dir}/${name}`);
  }
}

// release.json says what is really on the clock (wifi_load.py writes it). Every file must be exactly
// that, or nothing here changes: the WHAT'S LIVE page promises "the program that runs on your clock".
const releaseAt = join(firmware, 'release.json');
const release = existsSync(releaseAt) ? JSON.parse(readFileSync(releaseAt, 'utf8')) : null;
if (release) {
  const problems = [];
  if (!/^[\w.-]{1,40}$/.test(release.version ?? '') || Number.isNaN(Date.parse(release.releasedAt)) || !Array.isArray(release.files) || !release.files.length) problems.push('release.json is not complete');
  for (const { path, sha256: expected } of release.files ?? []) {
    if (!/^[\w-]+(\/[\w-]+)*\.\w+$/.test(path) || /settings\.toml|secrets/.test(path)) problems.push(`${path}: does not belong in a public copy`);
    else if (!existsSync(join(firmware, path))) { if (!path.startsWith('lib/')) problems.push(`${path}: in the release, but not here`); }
    else if (sha256(readFileSync(join(firmware, path))) !== expected) problems.push(`${path}: changed since the release`);
  }
  for (const path of files) {
    if (!path.includes('/_') && !(release.files ?? []).some((f) => f.path === path)) problems.push(`${path}: not in the release`);
  }
  if (problems.length) {
    console.error(`STOP. This is not what is on the clock (release ${release.version}):\n  ${problems.join('\n  ')}\nLoad it on the clock first, or check out the tag clock-${release.version}. Nothing was changed.`);
    process.exit(1);
  }
}
for (const file of files) {
  if (/CIRCUITPY_WIFI_PASSWORD\s*=\s*"/.test(readFileSync(join(firmware, file), 'utf8'))) throw new Error(`${file} looks like it holds a Wi-Fi password`);
}

rmSync(out, { recursive: true, force: true });
const hash = createHash('sha256');
for (const file of files) {
  mkdirSync(join(out, file, '..'), { recursive: true });
  copyFileSync(join(firmware, file), join(out, file));
  hash.update(file).update(readFileSync(join(firmware, file), 'utf8'));
}
const releaseOut = join(site, 'public/pixelos/release.json');
if (release) writeFileSync(releaseOut, JSON.stringify({ version: release.version, releasedAt: release.releasedAt, files: release.files.map(({ path, sha256: sum }) => ({ path, sha256: sum })) }, null, 1) + '\n');
else rmSync(releaseOut, { force: true });
// The simulator's synthio: webfakes.py plays the sounds with it.
const synthio = join(firmware, 'sim/fake_synthio.py');
if (existsSync(synthio)) {
  copyFileSync(synthio, join(site, 'public/pixelos/fake_synthio.py'));
  hash.update(readFileSync(synthio));
}
hash.update(readFileSync(join(site, 'public/pixelos/webfakes.py')));      // (its URL carries the version too)
const version = hash.digest('hex').slice(0, 12);
writeFileSync(join(site, 'public/pixelos/manifest.json'), JSON.stringify({ version, files }, null, 1) + '\n');
console.log(`copied ${files.length} files, version ${version}, ${release ? `release ${release.version}: every file matches` : 'no release.json yet'}`);
