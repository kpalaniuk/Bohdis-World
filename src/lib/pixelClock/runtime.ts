'use client';

// Runs the real PixelOS (Python) in the browser with Pyodide. Loaded only on the Pixel Clock play / make pages.
import { MANIFEST_URL, PYTHON_CDN, PYTHON_DIR, PYTHON_LOCK, bundleUrl } from './pythonFiles';

const FIRMWARE_DIR = '/pixel/firmware';
const NVM_KEY = 'pixelos-nvm-v1';
const FILES_KEY = 'pixelos-paint-v1';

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
  /** Is a second controller plugged in? */
  pad2: boolean;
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
    loadPyodide?: (options: { indexURL: string; lockFileContents?: string; packageBaseUrl?: string }) => Promise<Pyodide>;
    __pixelos?: { ready: boolean; frames: number; app: string; error?: string };
  }
}

let pyodidePromise: Promise<Pyodide> | null = null;
const logListeners = new Set<(line: string) => void>();

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error('Could not download Python. Check the Wi-Fi and reload.')); };
    document.head.appendChild(script);
  });
}

/** The browser gets the big files while the small ones are still on their way. */
function preload(name: string, as: 'script' | 'fetch') {
  const href = PYTHON_DIR + name;
  if (document.querySelector(`link[rel=preload][href="${href}"]`)) return;
  const link = document.createElement('link');
  Object.assign(link, { rel: 'preload', as, href });
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}

async function startPython(): Promise<Pyodide> {
  try {
    preload('pyodide.asm.js', 'script');
    preload('pyodide.asm.wasm', 'fetch');
    preload('python_stdlib.zip', 'fetch');
    if (!window.loadPyodide) await loadScript(`${PYTHON_DIR}pyodide.js`);
    return await window.loadPyodide!({ indexURL: PYTHON_DIR, lockFileContents: PYTHON_LOCK, packageBaseUrl: PYTHON_CDN });
  } catch (error) {
    console.warn('Our copy of Python did not start, trying the official one.', error);
    if (!window.loadPyodide) await loadScript(`${PYTHON_CDN}pyodide.js`);
    if (!window.loadPyodide) throw new Error('Python did not start.');
    return window.loadPyodide({ indexURL: PYTHON_CDN });
  }
}

function getPyodide(): Promise<Pyodide> {
  pyodidePromise ??= startPython().then((pyodide) => {
    const emit = (text: string) => logListeners.forEach((listener) => listener(text));
    pyodide.setStdout({ batched: emit });
    pyodide.setStderr({ batched: emit });
    return pyodide;
  });
  pyodidePromise.catch(() => { pyodidePromise = null; });
  return pyodidePromise;
}

type PixelOSFiles = Record<string, string>;          // "webfakes.py", "firmware/code.py", ...

/**
 * PixelOS as the site has it NOW: manifest.json always comes fresh from the server, and everything else is
 * asked for by that version. So kept files make it fast, but can never bring back old clock software.
 */
export async function loadPixelOS(): Promise<PixelOSFiles> {
  const manifest = await (await fetch(MANIFEST_URL, { cache: 'no-cache' })).json() as { version: string; files: string[] };
  try {
    const response = await fetch(bundleUrl(manifest.version));
    const bundle = await response.json() as { version: string; files: PixelOSFiles };
    if (response.ok && bundle.version === manifest.version && manifest.files.every((file) => `firmware/${file}` in bundle.files)) return bundle.files;
  } catch { /* not there: file by file */ }
  // synthio missing? Then PixelOS uses its old beeps.
  const names = ['webfakes.py', 'fake_synthio.py', ...manifest.files.map((file) => `firmware/${file}`)];
  const sources = await Promise.all(names.map(async (name) => {
    const response = await fetch(`/pixelos/${name}?v=${manifest.version}`);
    if (!response.ok && name !== 'fake_synthio.py') throw new Error(`Missing ${name}`);
    return response.ok ? response.text() : null;
  }));
  return Object.fromEntries(names.flatMap((name, i) => (sources[i] === null ? [] : [[name, sources[i]]])));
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

/** The Pixel Paint pictures: { "/paint/1.bin": base64 }. */
function readFiles(): Array<[string, number[]]> {
  try {
    const saved = JSON.parse(localStorage.getItem(FILES_KEY) || '{}') as Record<string, string>;
    return Object.entries(saved).map(([name, raw]) => [name, Array.from(atob(raw), (c) => c.charCodeAt(0))]);
  } catch {
    return [];
  }
}

function writeFiles(files: Array<[string, Uint8Array]>) {
  try {
    const saved = Object.fromEntries(files.map(([name, bytes]) => [name, btoa(String.fromCharCode(...bytes))]));
    localStorage.setItem(FILES_KEY, JSON.stringify(saved));
  } catch {
    // Same as writeNvm.
  }
}

type AudioCommand = ['play' | 'stop', number, number] | ['wave' | 'synth', number, Uint8Array];

/** The clock's speaker: synthio through synth-worklet.js, and the old square-wave beeps when that can't run.
 *  Must be resumed from a tap or key press. */
export class Beeper {
  private context: AudioContext | null = null;
  private synth: AudioWorkletNode | null = null;
  private waves = new Map<number, Int16Array>();
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  muted = false;

  unlock() {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.context) {
      this.context = new Ctor();
      void this.loadSynth(this.context);
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  private async loadSynth(context: AudioContext) {
    try {
      await context.audioWorklet.addModule('/pixelos/synth-worklet.js');
      const node = new AudioWorkletNode(context, 'pixel-synth', { numberOfInputs: 0, outputChannelCount: [1] });
      this.waves.forEach((wave, id) => node.port.postMessage({ id, wave }));
      node.connect(context.destination);
      this.stop();
      this.synth = node;
    } catch {
      // An old browser: run() plays the loudest voice as a square wave.
    }
  }

  run([cmd, a, b]: AudioCommand) {
    if (cmd === 'play') return this.play(a, b as number);
    if (cmd === 'stop') return this.stop();
    if (cmd === 'wave') {
      const wave = new Int16Array((b as Uint8Array).slice().buffer);
      this.waves.set(a, wave);
      this.synth?.port.postMessage({ id: a, wave });
      return;
    }
    if (this.muted || this.context?.state !== 'running') return;
    const nums = new Float32Array((b as Uint8Array).slice().buffer);
    if (this.synth) return this.synth.port.postMessage({ rate: a, nums });
    const note = loudestVoice(nums);
    if (note) this.play(note.freq, note.gain * 9000); else this.stop();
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
    this.synth?.port.postMessage({ stop: true });
    try { this.osc?.stop(); } catch { /* already stopped */ }
    this.osc?.disconnect();
    this.gain?.disconnect();
    this.osc = null;
    this.gain = null;
  }
}

/** The loudest voice in the last step of a "synth" command (11 numbers per voice, see synth_step in webfakes.py). */
export function loudestVoice(nums: Float32Array): { freq: number; gain: number } | null {
  let last = 0;
  for (let i = 0; i < nums.length; i += 1 + nums[i] * 11) last = i;
  let best: { freq: number; gain: number } | null = null;
  for (let v = 0; v < (nums[last] ?? 0); v++) {
    const at = last + 1 + v * 11;
    if (nums[at + 6] > (best?.gain ?? 0.02)) best = { freq: nums[at + 5], gain: nums[at + 6] };
  }
  return best;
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
      'lambda utc, p1, p2, arc, pad2: webfakes.tick(utc, p1=list(p1), p2=list(p2), arcade=list(arc), pad2=pad2)',
    ) as PyCallable;
    this.installFn = webfakes.install_app;
    this.launchFn = webfakes.launch;
    this.appsFn = webfakes.apps;
  }

  /** Downloads Python (first time), copies PixelOS into it and boots to the clock. */
  static async start(onStatus: (text: string) => void = () => {}): Promise<PixelOSRuntime> {
    onStatus('Downloading Python...');
    const [pyodide, files] = await Promise.all([getPyodide(), loadPixelOS()]);
    pyodide.FS.mkdirTree(`${FIRMWARE_DIR}/pixelos`);
    pyodide.FS.mkdirTree(`${FIRMWARE_DIR}/apps`);
    for (const [name, source] of Object.entries(files)) pyodide.FS.writeFile(`/pixel/${name}`, source);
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
      files: this.pyodide.toPy(new Map(readFiles())),
    }) as PyProxyLike | undefined;
    result?.destroy?.();
  }

  onLog(listener: (line: string) => void): () => void {
    logListeners.add(listener);
    return () => logListeners.delete(listener);
  }

  tick(held: HeldButtons): PixelFrame {
    const result = this.tickFn(Date.now() / 1000, [...held.p1], [...held.p2], [...held.arcade], held.pad2) as PyProxyLike;
    const [pixels, palette, leds, audio, nvm, app, files] = result.toJs({ create_proxies: false }) as
      [Uint8Array, number[], number[], AudioCommand[], Uint8Array | null | undefined, string, Array<[string, Uint8Array]> | null | undefined];
    result.destroy();
    for (const command of audio) this.beeper.run(command);
    if (nvm) writeNvm(nvm);
    if (files) writeFiles(files);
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
