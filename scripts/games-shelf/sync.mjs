import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { site } from './paths.mjs';
import { build } from './build.mjs';

const args = process.argv.slice(2);
const refIndex = args.indexOf('--ref');
const sourceArg = args.find((arg, i) => !arg.startsWith('--') && (refIndex < 0 || i !== refIndex + 1)) || process.env.GAMES_SOURCE;
if (!sourceArg) fail('say where the source repository is: npm run games:sync -- path/to/source-repo (or set GAMES_SOURCE)');
const source = resolve(sourceArg);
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

// The source project's own name stays out of this public repository. It is read from the source folder and
// its remote, never written here, and taken out of the comments that carry it.
function sourceNames() {
  const remote = spawnSync('git', ['-C', source, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).stdout?.trim();
  return [...new Set([basename(source), remote && basename(remote, '.git')].filter(Boolean))]
    .map((name) => name.split(/[^a-z0-9]+/i).filter(Boolean).join('[\\s_-]*'));
}
function withoutSourceName(root, files) {
  for (const name of sourceNames()) for (const file of files) {
    if (!/\.(html|js|css|md|svg)$/.test(file)) continue;
    const path = join(root, 'games-shelf', file);
    const text = readFileSync(path, 'utf8');
    const clean = text.replace(new RegExp(`${name} local`, 'gi'), 'Local').replace(new RegExp(name, 'gi'), 'this collection');
    if (clean !== text) writeFileSync(path, clean);
  }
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
  withoutSourceName(temp, sourceFiles);

  // The untouched originals. What the site serves is packed from them by build.mjs.
  const vendorRoot = join(site, 'vendor/games-shelf');
  rmSync(vendorRoot, { recursive: true, force: true });
  mkdirSync(vendorRoot, { recursive: true });
  for (const file of upstreamFiles) {
    const destination = join(vendorRoot, file);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, readSourceFile(temp, file));
  }
  for (const game of copiedGames) cpSync(join(sourceRoot, 'games', game.key), join(vendorRoot, 'games', game.key), { recursive: true });

  const listPath = join(site, 'src/lib/gamesShelf/list.json');
  mkdirSync(dirname(listPath), { recursive: true });
  writeFileSync(listPath, `${JSON.stringify(copiedGames, null, 2)}\n`);

  const manifestFiles = walk(vendorRoot).map((file) => {
    const rel = relative(vendorRoot, file).split('\\').join('/');
    return { path: rel, sha256: createHash('sha256').update(readFileSync(file)).digest('hex') };
  }).sort((a, b) => a.path.localeCompare(b.path));
  const version = readFileSync(join(sourceRoot, 'version.js'), 'utf8').match(/APP_VERSION\s*=\s*['"]([^'"]+)/)?.[1] || 'unknown';
  writeFileSync(join(site, 'scripts/games-shelf/manifest.json'), `${JSON.stringify({ sourceRef: ref, sourceCommit: commit, choganRevision: version, date: new Date().toISOString().slice(0, 10), files: manifestFiles }, null, 2)}\n`);
  console.log(`games:sync: copied ${copiedGames.length} games and ${manifestFiles.length} files from ${ref} (${commit.slice(0, 7)})`);
  const { missed } = build();
  for (const line of missed) console.warn(`games:sync: art line not found, the game keeps its plain drawing there: ${line}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
