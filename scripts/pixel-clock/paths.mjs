// Where things are, for the Pixel Clock sync scripts.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** This website. (PIXEL_CLOCK_SITE: a copy, for the tests.) */
export const site = process.env.PIXEL_CLOCK_SITE ? resolve(process.env.PIXEL_CLOCK_SITE) : resolve(new URL('../..', import.meta.url).pathname);

/** The Pixel Clock repo: the path you typed, or ~/dev/bohdi-pixel-clock. */
export const findRepo = (path) => resolve(path || join(homedir(), 'dev/bohdi-pixel-clock'));

/** The folder with code.py: <repo>/firmware, or the path itself when it IS the firmware folder. */
export function findFirmware(path) {
  const repo = findRepo(path);
  const found = [join(repo, 'firmware'), repo].find((dir) => existsSync(join(dir, 'code.py')));
  if (!found) throw new Error(`No PixelOS at ${repo}`);
  return found;
}
