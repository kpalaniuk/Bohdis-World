import { homedir } from 'node:os';
import { resolve } from 'node:path';

export const site = resolve(new URL('../..', import.meta.url).pathname);
export const defaultSource = resolve(homedir(), 'dev/emerald-kids');
