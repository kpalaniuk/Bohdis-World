// The same password format as src/lib/server/passwords.ts (its verifyPassword reads this).
import { randomBytes, scryptSync } from 'node:crypto';

export async function scryptHash(secret) {
  const salt = randomBytes(16);
  const hash = scryptSync(secret, salt, 64, { N: 16_384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
}
