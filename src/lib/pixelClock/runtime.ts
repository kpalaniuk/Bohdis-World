'use client';

// Runs the real PixelOS (Python) in the browser with Pyodide. Loaded only on the Pixel Clock
// play / make pages: the ~10 MB Python runtime comes from the jsDelivr CDN the first time.

export const PYODIDE_VERSION = '0.29.3';
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const FIRMWARE_DIR = '/pixel/firmware';
const NVM_KEY = 'pixelos-nvm-v1';

export const BUTTONS = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'B', 'X', 'Y', 'L', 'R', 'START', 'SELECT'] as const;
export type PadButton = (typeof BUTTONS)[number];
export type ArcadeButton = 'B1' | 'B2';

export interface PixelFrame {
  pixels: Uint8Array;       // 64 * 64 palette indexes, row by row
  palette: number[];        // 0xRRGGBB per palette slot (un-dimmed, like the simulator)
  leds: [number, number];   // arcade button lights, 0..65535
  app: string;
}

export interface HeldButtons {
  p1: Set<PadButton>;
  p2: Set<PadButton>;
  arcade: Set<ArcadeButton>;
}

interface PyProxyLike {
  toJs: (options?: Record<string, unknown>) => unknown;
  destroy: () => void;
}
interface PyCallable {
  (...args: unknown[]): unknown;
}
interface Pyodide {
  FS: { mkdirTree: (path: string) => void; writeFile: (path: string, data: string | Uint8Array) => void };
  runPython: (code: string) => unknown;
  globals: { get: (name: string) => unknown };
  setStdout: (options: { batched: (text: string) => void }) => void;
  setStderr: (options: { batched: (text: string) => void }) => void;
  toPy: (value: unknown) => unknown;
}

declare global {
  interface Window {
    loadPyodide?: (options: { indexURL: string }) => Promise<Pyodide>;
    __pixelos?: { ready: boolean; frames: number; app: string; error?: string };
  }
}

let pyodidePromise: Promise<Pyodide> | null = null;
const logListeners = new Set<(line: string) => void>();

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-pyodide="${src}"]`);
    if (existing && window.loadPyodide) return resolve();
    const script = existing ?? document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.pyodide = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not download Python. Check the Wi-Fi and reload.'));
    if (!existing) document.head.appendChild(script);
  });
}

async function getPyodide(onStatus: (text: string) => void): Promise<Pyodide> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onStatus('Downloading Python...');
      await loadScript(`${PYODIDE_URL}pyodide.js`);
      if (!window.loadPyodide) throw new Error('Python did not start.');
      const pyodide = await window.loadPyodide({ indexURL: PYODIDE_URL });
      const emit = (text: string) => logListeners.forEach((listener) => listener(text));
      pyodide.setStdout({ batched: emit });
      pyodide.setStderr({ batched: emit });
      return pyodide;
    })();
    pyodidePromise.catch(() => { pyodidePromise = null; });
  }
  return pyodidePromise;
}

function readNvm(): Uint8Array | null {
  try {
    const raw = localStorage.getItem(NVM_KEY);
    if (!raw) return null;
    const binary = atob(raw);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function writeNvm(bytes: Uint8Array) {
  try {
    // Only the used part: PXOS + 2-byte length + JSON.
    const used = bytes[0] === 0x50 ? Math.min(bytes.length, 6 + ((bytes[4] << 8) | bytes[5])) : 0;
    let binary = '';
    for (let i = 0; i < used; i++) binary += String.fromCharCode(bytes[i]);
    localStorage.setItem(NVM_KEY, btoa(binary));
  } catch {
    // Private mode or full storage: high scores just won't survive a reload.
  }
}

/** Square-wave beeps like the clock's speaker. Must be resumed from a tap or key press. */
export class Beeper {
  private context: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  muted = false;

  unlock() {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.context ??= new Ctor();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  play(freq: number, amp: number) {
    if (this.muted || !this.context || this.context.state !== 'running') return;
    const volume = Math.min(0.2, (amp / 9000) * 0.12 + 0.02);
    if (!this.osc) {
      this.osc = this.context.createOscillator();
      this.gain = this.context.createGain();
      this.osc.type = 'square';
      this.osc.connect(this.gain).connect(this.context.destination);
      this.osc.frequency.value = freq;
      this.gain.gain.value = volume;
      this.osc.start();
    } else {
      this.osc.frequency.setValueAtTime(freq, this.context.currentTime);
      this.gain!.gain.setValueAtTime(volume, this.context.currentTime);
    }
  }

  stop() {
    try { this.osc?.stop(); } catch { /* already stopped */ }
    this.osc?.disconnect();
    this.gain?.disconnect();
    this.osc = null;
    this.gain = null;
  }
}

export class PixelOSRuntime {
  private tickFn: PyCallable;
  private installFn: PyCallable;
  private launchFn: PyCallable;
  private appsFn: PyCallable;
  readonly beeper = new Beeper();

  private constructor(private pyodide: Pyodide) {
    const webfakes = pyodide.runPython('import webfakes\nwebfakes') as Record<string, PyCallable>;
    this.tickFn = pyodide.runPython(
      'lambda utc, p1, p2, arc: webfakes.tick(utc, p1=list(p1), p2=list(p2), arcade=list(arc))',
    ) as PyCallable;
    this.installFn = webfakes.install_app;
    this.launchFn = webfakes.launch;
    this.appsFn = webfakes.apps;
  }

  /** Downloads Python (first time), copies PixelOS into it and boots to the clock. */
  static async start(onStatus: (text: string) => void = () => {}): Promise<PixelOSRuntime> {
    const pyodide = await getPyodide(onStatus);
    onStatus('Copying PixelOS...');
    const manifest = await (await fetch('/pixelos/manifest.json', { cache: 'no-cache' })).json() as { version: string; files: string[] };
    const sources = await Promise.all([
      fetch(`/pixelos/webfakes.py?v=${manifest.version}`).then((r) => r.text()),
      ...manifest.files.map((file) => fetch(`/pixelos/firmware/${file}?v=${manifest.version}`).then((r) => {
        if (!r.ok) throw new Error(`Missing ${file}`);
        return r.text();
      })),
    ]);
    pyodide.FS.mkdirTree(`${FIRMWARE_DIR}/pixelos`);
    pyodide.FS.mkdirTree(`${FIRMWARE_DIR}/apps`);
    pyodide.FS.writeFile('/pixel/webfakes.py', sources[0]);
    manifest.files.forEach((file, index) => pyodide.FS.writeFile(`${FIRMWARE_DIR}/${file}`, sources[index + 1]));
    pyodide.runPython("import sys\nif '/pixel' not in sys.path: sys.path.insert(0, '/pixel')");
    onStatus('Starting PixelOS...');
    const runtime = new PixelOSRuntime(pyodide);
    runtime.boot();
    return runtime;
  }

  boot() {
    const nvm = readNvm();
    const boot = this.pyodide.runPython('import webfakes\nwebfakes.boot') as PyCallable & { callKwargs: (...a: unknown[]) => unknown };
    const result = boot.callKwargs(FIRMWARE_DIR, {
      utc: Date.now() / 1000,
      tz_offset_s: -new Date().getTimezoneOffset() * 60,
      nvm: nvm ? this.pyodide.toPy(Array.from(nvm)) : null,
    }) as PyProxyLike | undefined;
    result?.destroy?.();
  }

  onLog(listener: (line: string) => void): () => void {
    logListeners.add(listener);
    return () => logListeners.delete(listener);
  }

  tick(held: HeldButtons): PixelFrame {
    const result = this.tickFn(Date.now() / 1000, [...held.p1], [...held.p2], [...held.arcade]) as PyProxyLike;
    const [pixels, palette, leds, audio, nvm, app] = result.toJs({ create_proxies: false }) as
      [Uint8Array, number[], number[], Array<[string, number, number]>, Uint8Array | null | undefined, string];
    result.destroy();
    for (const [cmd, freq, amp] of audio) {
      if (cmd === 'play') this.beeper.play(freq, amp);
      else this.beeper.stop();
    }
    if (nvm) writeNvm(nvm);
    return { pixels, palette, leds: [leds[0] ?? 0, leds[1] ?? 0], app };
  }

  /** Writes apps/<name>.py and refreshes the menu. */
  installApp(name: string, source: string) {
    const result = this.installFn(name, source) as PyProxyLike | string | undefined;
    if (result && typeof result === 'object') result.destroy?.();
  }

  launch(name: string) {
    this.beeper.stop();
    this.launchFn(name);
  }

  apps(): Array<[string, string]> {
    const result = this.appsFn() as PyProxyLike;
    const list = result.toJs() as Array<[string, string]>;
    result.destroy();
    return list;
  }

  /** Reads a firmware file back (the editor starts from apps/_my_app.py). */
  readFile(path: string): string {
    return this.pyodide.runPython(`open(${JSON.stringify(`${FIRMWARE_DIR}/${path}`)}).read()`) as string;
  }
}
