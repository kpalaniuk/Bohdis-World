import { MANIFEST_URL, PYTHON_DIR, bundleUrl } from './pythonFiles';

/**
 * Gets Python while he looks at his dashboard, so PLAY opens fast. Only downloads: nothing runs yet. The browser keeps
 * the files for a year, so this costs something once. Not when he saves data.
 */
export function warmUpPython(): () => void {
  const { saveData } = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection ?? {};
  if (saveData) return () => {};
  const get = (url: string, cache?: RequestCache) => fetch(url, { cache, priority: 'low' } as RequestInit);
  const timer = setTimeout(async () => {
    try {
      const { version } = await (await get(MANIFEST_URL, 'no-cache')).json();
      for (const url of [bundleUrl(version), ...['pyodide.js', 'pyodide.asm.js', 'python_stdlib.zip', 'pyodide.asm.wasm'].map((name) => PYTHON_DIR + name)]) await (await get(url)).arrayBuffer();
    } catch { /* PLAY gets them itself */ }
  }, 2500);
  return () => clearTimeout(timer);          // (what is on its way may finish: PLAY uses it)
}
