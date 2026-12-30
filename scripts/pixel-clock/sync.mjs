// npm run pixel-clock:sync -- [path/to/bohdi-pixel-clock] [--shots path/to/pictures]
//
// Brings the site in step with the Pixel Clock repo: the firmware (PLAY), THE GUIDE with its
// pictures, and the build book (BUILD, FIX IT). A path to only a firmware folder works too; then
// the book stays as it is.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { findRepo, site } from './paths.mjs';

const args = process.argv.slice(2);
const path = args[0]?.startsWith('--') ? undefined : args[0];

function run(script, extra) {
  const result = spawnSync(process.execPath, [join(site, 'scripts/pixel-clock', script), ...extra], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('copy-firmware.mjs', path ? [path] : []);
run('copy-guide.mjs', args);
run('make-shelf.mjs', []);
if (existsSync(join(findRepo(path), 'book/build-book.html'))) run('extract-book.mjs', path ? [path] : []);
else console.log('no build book there: BUILD and FIX IT stay as they are');
