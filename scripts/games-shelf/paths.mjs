import { resolve } from 'node:path';

export const site = resolve(new URL('../..', import.meta.url).pathname);
