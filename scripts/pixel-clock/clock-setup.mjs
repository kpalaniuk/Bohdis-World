// For Dad, on his own Mac. This changes the REAL database.
//
//   npm run pixel-clock:setup -- password <username>    forgot the password? choose a new one
//   npm run pixel-clock:setup -- users                  which usernames are there?
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY: from the environment, or add --env path/to/.env.local
// The password is typed in hidden, and only its hash goes to the database.
// (The bridge's token and DAD'S CODE: firmware/bridge/*.command in the Pixel Clock repo.)
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { createClient } from '@supabase/supabase-js';
import { scryptHash } from './scrypt.mjs';

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const envFile = option('--env');
if (envFile) process.loadEnvFile(envFile);
const [command, username] = args;

const fail = (message) => { console.error(message); process.exit(1); };
if (!['password', 'users'].includes(command)) fail('Use: password <username> | users');
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!url || !key) fail('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or add --env path/to/.env.local');
const db = createClient(url, key, { auth: { persistSession: false } });
const must = ({ data, error }) => { if (error) fail(`Database: ${error.message}`); return data; };

function hidden(question) {
  if (!process.stdin.isTTY) fail('Run this in a Terminal window: it asks you to type something in.');
  process.stdout.write(question);
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, done) => done() }), terminal: true });
  return new Promise((done) => rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); done(answer.trim()); }));
}
async function twice(what, ok, rule) {
  const first = await hidden(`${what}: `);
  if (!ok(first)) fail(rule);
  if ((await hidden('Same again: ')) !== first) fail('Those were not the same. Nothing changed.');
  return first;
}

if (command === 'users') {
  for (const user of must(await db.from('bohdi_simple_users').select('username, display_name, role'))) console.log(`${user.username}  (${user.display_name}, ${user.role})`);
} else {
  const [user] = must(await db.from('bohdi_simple_users').select('id').eq('username', (username ?? '').toLowerCase()));
  if (!user) fail('No player with that username. Try: users');
  const password = await twice('New password', (p) => p.length >= 6 && p.length <= 200, 'At least 6 characters. Nothing changed.');
  must(await db.from('bohdi_simple_users').update({ password_hash: await scryptHash(password) }).eq('id', user.id).select('id'));
  must(await db.from('bohdi_sessions').delete().eq('user_id', user.id).select('id'));
  console.log('Done. Log in with the new password.');
}
