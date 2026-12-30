'use client';

import { preload } from 'react-dom';
import { PYTHON_DIR } from '@/lib/pixelClock/pythonFiles';

/**
 * The browser starts with the big Python files while it still reads the page. Only in the page from the server:
 * in a server layout these hints also travel with <Link>'s prefetch, and every page would download 3 MB.
 */
export function PythonFirst({ children }: { children: React.ReactNode }) {
  if (typeof window === 'undefined') {
    preload(`${PYTHON_DIR}pyodide.asm.wasm`, { as: 'fetch', crossOrigin: 'anonymous' });
    preload(`${PYTHON_DIR}python_stdlib.zip`, { as: 'fetch', crossOrigin: 'anonymous' });
    preload(`${PYTHON_DIR}pyodide.asm.js`, { as: 'script', crossOrigin: 'anonymous' });
  }
  return children;
}
