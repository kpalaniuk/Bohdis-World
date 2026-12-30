import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { site, defaultSource } from './paths.mjs';

const args = process.argv.slice(2);
const source = resolve(args.find((arg) => !arg.startsWith('--')) || defaultSource);
const refIndex = args.indexOf('--ref');
const ref = refIndex >= 0 ? args[refIndex + 1] : 'master';
const SKIP = ['petgame']; // Toy for very small children; not offered here.
const upstreamFiles = ['LICENSE', 'SOURCE.md', 'version.js', 'lib/chogan.css', 'lib/chogan.js', 'lib/cue.js', 'lib/early.js'];
const forbidden = [/fetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /importScripts/, /new\s+Worker/];
const allowedUrls = ['http://www.w3.org/', 'https://github.com/choganhq/chogan', 'https://database.lichess.org/'];

function fail(message) {
  console.error(`games:sync: ${message}`);
  process.exit(1);
}

// The name (master) is turned into one commit first, so every read below is of the same moment
// even if the source repository moves on while this runs.
function resolveCommit() {
  const result = spawnSync('git', ['-C', source, 'rev-parse', '--verify', `${ref}^{commit}`], { encoding: 'utf8' });
  if (result.status !== 0) fail(`could not find ${ref} in the source repository`);
  return result.stdout.trim();
}
const commit = resolveCommit();

function gitArchive() {
  const result = spawnSync('git', ['-C', source, 'archive', commit, 'games-shelf'], { encoding: null, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) fail(`could not read ${ref} from the source repository`);
  return result.stdout;
}

function gitShow(path) {
  const result = spawnSync('git', ['-C', source, 'show', `${commit}:${path}`], { encoding: 'utf8' });
  if (result.status !== 0) fail(`could not read ${path} at ${ref}`);
  return result.stdout;
}

function extract(buffer, target) {
  const result = spawnSync('tar', ['-x', '-f', '-', '-C', target], { input: buffer, encoding: null });
  if (result.status !== 0) fail('could not extract the source archive');
}

function readSourceFile(root, path) {
  return readFileSync(join(root, 'games-shelf', path));
}

function parseGames(text) {
  const entries = [];
  const pattern = /\{key:'([^']+)',name:'([^']+)',group:'(together|alone)',players:'(1|2|both)'/g;
  for (const match of text.matchAll(pattern)) entries.push({ key: match[1], name: match[2], group: match[3], players: match[4] });
  return entries;
}

function isAllowedUrl(url) {
  return allowedUrls.some((allowed) => url.startsWith(allowed));
}

function checkSafety(root, files) {
  for (const file of files) {
    if (!/\.(html|js|css)$/.test(file)) continue;
    const text = readFileSync(join(root, 'games-shelf', file), 'utf8');
    for (const pattern of forbidden) if (pattern.test(text)) fail(`safety check tripped in ${file}: ${pattern}`);
    const urls = text.match(/https?:\/\/[^\s"'`<>)]*/g) || [];
    for (const url of urls) if (!isAllowedUrl(url)) fail(`safety check tripped in ${file}: ${url}`);
  }
}

function walk(root) {
  const result = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) result.push(...walk(path));
    else result.push(path);
  }
  return result;
}

const temp = mkdtempSync(join(tmpdir(), 'games-shelf-sync-'));
try {
  extract(gitArchive(), temp);
  const sourceRoot = join(temp, 'games-shelf');
  const readyMade = parseGames(gitShow('src/lib/extras/ready-made.ts'));
  const copiedGames = readyMade.filter((game) => !SKIP.includes(game.key));
  const sourceFiles = [
    ...upstreamFiles,
    ...copiedGames.flatMap(({ key }) => walk(join(sourceRoot, 'games', key)).map((file) => relative(sourceRoot, file))),
  ];
  checkSafety(temp, sourceFiles);

  const publicRoot = join(site, 'public/games-shelf');
  rmSync(publicRoot, { recursive: true, force: true });
  mkdirSync(publicRoot, { recursive: true });
  for (const file of upstreamFiles) {
    const destination = join(publicRoot, file);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, readSourceFile(temp, file));
  }
  for (const game of copiedGames) cpSync(join(sourceRoot, 'games', game.key), join(publicRoot, 'games', game.key), { recursive: true });
  mkdirSync(join(publicRoot, 'lib'), { recursive: true });
  writeFileSync(join(publicRoot, 'lib/ek-theme.css'), `/* This site's own look; generated from scripts/games-shelf/site-theme.css. */\n${readFileSync(join(site, 'scripts/games-shelf/site-theme.css'), 'utf8')}`);

  const listPath = join(site, 'src/lib/gamesShelf/list.json');
  mkdirSync(dirname(listPath), { recursive: true });
  writeFileSync(listPath, `${JSON.stringify(copiedGames, null, 2)}\n`);

  const manifestFiles = walk(publicRoot).map((file) => {
    const rel = relative(publicRoot, file).split('\\').join('/');
    return { path: rel, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), kind: rel === 'lib/ek-theme.css' ? 'site' : 'upstream' };
  }).sort((a, b) => a.path.localeCompare(b.path));
  const version = readFileSync(join(sourceRoot, 'version.js'), 'utf8').match(/APP_VERSION\s*=\s*['"]([^'"]+)/)?.[1] || 'unknown';
  writeFileSync(join(site, 'scripts/games-shelf/manifest.json'), `${JSON.stringify({ sourceRef: ref, sourceCommit: commit, choganRevision: version, date: new Date().toISOString().slice(0, 10), files: manifestFiles }, null, 2)}\n`);
  console.log(`games:sync: copied ${copiedGames.length} games and ${manifestFiles.length} files from ${ref} (${commit.slice(0, 7)})`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
