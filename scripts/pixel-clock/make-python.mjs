// Makes the site's own small copy of Pyodide (Python for the browser) in public/pixelos/python/<version>/.
//
//   node scripts/pixel-clock/make-python.mjs
//
// The official files are 5.3 MB to download and half of that is a standard library we hardly use. This keeps the
// program itself untouched (pyodide.js, pyodide.asm.js, pyodide.asm.wasm) and makes a smaller library:
// only the modules PixelOS, Pyodide and a kid's own app can need, already compiled (starts faster).
// Every file is stored Brotli-compressed; next.config.ts tells the browser so.
//
// New Pyodide, or a module more? Change VERSION or BUILD here AND in src/lib/pixelClock/pythonFiles.ts. The folder's
// name must change with every change in it: browsers keep these files for a year.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { site } from './paths.mjs';

const VERSION = '0.29.3';
const BUILD = 1;
const CDN = `https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/`;
const out = join(site, `public/pixelos/python/${VERSION}-${BUILD}`);
const cache = join(tmpdir(), `pyodide-${VERSION}`);

// Everything a small app might try. (The real clock has even fewer.)
const EXTRA = ['array', 'base64', 'binascii', 'bisect', 'calendar', 'cmath', 'collections', 'collections.abc', 'colorsys', 'copy', 'dataclasses', 'datetime',
  'enum', 'errno', 'fractions', 'functools', 'gc', 'hashlib', 'heapq', 'io', 'itertools', 'json', 'math', 'numbers', 'operator', 'os', 'pprint', 'queue',
  'random', 're', 'statistics', 'string', 'struct', 'sys', 'textwrap', 'time', 'timeit', 'traceback', 'types', 'typing', 'zlib'];

mkdirSync(cache, { recursive: true });
for (const name of ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  if (existsSync(join(cache, name))) continue;
  const response = await fetch(CDN + name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  writeFileSync(join(cache, name), Buffer.from(await response.arrayBuffer()));
}

const { loadPyodide } = createRequire(import.meta.url)(join(cache, 'pyodide.js'));
const py = await loadPyodide({ indexURL: `${cache}/` });
const pixelos = join(site, 'public/pixelos');
const FIRMWARE = '/pixel/firmware';
for (const dir of ['pixelos', 'apps']) py.FS.mkdirTree(`${FIRMWARE}/${dir}`);
for (const name of ['webfakes.py', 'fake_synthio.py']) py.FS.writeFile(`/pixel/${name}`, readFileSync(join(pixelos, name), 'utf8'));
for (const name of JSON.parse(readFileSync(join(pixelos, 'manifest.json'), 'utf8')).files) py.FS.writeFile(`${FIRMWARE}/${name}`, readFileSync(join(pixelos, 'firmware', name), 'utf8'));
py.globals.set('EXTRA', py.toPy(EXTRA));
py.setStdout({ batched: () => {} });
py.setStderr({ batched: () => {} });

const { files, zip } = py.runPython(`
import sys, importlib, io, zipfile
for name in EXTRA:
    importlib.import_module(name)
def used():
    return {m.__spec__.name for m in list(sys.modules.values()) if getattr(m, "__spec__", None)} | set(sys.modules)
sys.path.insert(0, "/pixel")
import webfakes
webfakes.boot("${FIRMWARE}", utc=1.79e9)
u = 1.79e9
for name, _ in webfakes.apps():
    webfakes.launch(name)
    for i in range(120):
        u += 0.033
        webfakes.tick(u, p1=["B"] if i % 9 == 0 else ["RIGHT"] if i % 7 == 0 else [])
# An app that crashes, and one that Python can't read: both need more of the library.
for bad in ("class App:\\n    NAME = 'X'\\n    def start(self, ctx):\\n        self.nope()\\n", "class App\\n"):
    webfakes.install_app("my_bad", bad)
    try:
        webfakes.launch("my_bad")
        webfakes.tick(u + 1)
    except Exception:
        import traceback
        traceback.format_exc()

from importlib._bootstrap_external import _code_to_timestamp_pyc
source = zipfile.ZipFile("/lib/python313.zip")
names = set(source.namelist())
keep = set()
for name in used():
    base = name.replace(".", "/")
    for path in (base + ".py", base + "/__init__.py"):
        if path in names:
            keep.add(path)
# Packages that load their parts late, and the parents of everything.
keep |= {n for n in names if n.startswith(("encodings/utf_8", "encodings/latin_1", "encodings/ascii", "_pyodide/", "pyodide/", "_sysconfigdata")) and n.endswith(".py")}
for path in list(keep):
    parts = path.split("/")[:-1]
    while parts:
        if "/".join(parts) + "/__init__.py" in names:
            keep.add("/".join(parts) + "/__init__.py")
        parts.pop()
import types
def thin(code):
    """One line number for each function instead of a table of columns: a quarter less to download. His own code keeps everything."""
    n, table = len(code.co_code) // 2, bytearray()
    while n > 0:                          # "no columns, the function's first line" for 8 instructions at a time
        table += bytes((0x80 | 13 << 3 | min(n, 8) - 1, 0))
        n -= 8
    return code.replace(co_linetable=bytes(table), co_consts=tuple(thin(c) if isinstance(c, types.CodeType) else c for c in code.co_consts))
data = io.BytesIO()
with zipfile.ZipFile(data, "w", zipfile.ZIP_STORED) as target:        # (stored: Brotli packs the whole better, and Python needn't unpack)
    for path in sorted(keep):
        text = source.read(path)
        # Pyodide's own files need their doc strings, the rest can do without.
        level = 0 if "pyodide" in path else 2
        code = compile(text, "/lib/python313.zip/" + path, "exec", dont_inherit=True, optimize=level)
        if level:
            code = thin(code)
        target.writestr(zipfile.ZipInfo(path + "c", (2026, 1, 1, 0, 0, 0)), bytes(_code_to_timestamp_pyc(code, 0, 0)))
from pyodide.ffi import to_js
from js import Object
to_js({"files": sorted(keep), "zip": data.getvalue()}, dict_converter=Object.fromEntries)
`);

rmSync(join(site, 'public/pixelos/python'), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let total = 0;
const save = (name, data) => {
  const packed = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
  writeFileSync(join(out, name), packed);
  total += packed.length;
  console.log(`${name}: ${data.length.toLocaleString('en-US')} -> ${packed.length.toLocaleString('en-US')}`);
};
for (const name of ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm']) save(name, readFileSync(join(cache, name)));
save('python_stdlib.zip', Buffer.from(zip));
console.log(`${files.length} modules, ${total.toLocaleString('en-US')} bytes in all -> ${out}`);
process.exit(0);
