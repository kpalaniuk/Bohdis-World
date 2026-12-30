// Where the browser's Python comes from: our own small copy (scripts/pixel-clock/make-python.mjs), else the official one.
// The folder's name changes with everything in it, so a browser may keep these files for a year (next.config.ts).
export const PYODIDE_VERSION = '0.29.3';
export const PYTHON_DIR = `/pixelos/python/${PYODIDE_VERSION}-1/`;
export const PYTHON_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** The head of the official pyodide-lock.json, without its list of 300 packages: PixelOS uses none of them. */
export const PYTHON_LOCK = JSON.stringify({
  info: { abi_version: '2025_0', arch: 'wasm32', platform: 'emscripten_4_0_9', python: '3.13.2', version: '0.28.0.dev0' },
  packages: {},
});

export const MANIFEST_URL = '/pixelos/manifest.json';
/** All of PixelOS in one file, made at build time. `version` is a hash of everything in it. */
export const bundleUrl = (version: string) => `/pixelos/run/${version}`;
