'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SHELF, shelfFace, type Leds } from '@/lib/pixelClock/ledFace';
import { LedPainter, SIZE } from '@/lib/pixelClock/leds';
import shelf from '@/lib/pixelClock/shelf.webp';

const CELL = 8;
const CALM = '(prefers-reduced-motion: reduce)';
const watchCalm = (changed: () => void) => { const query = window.matchMedia(CALM); query.addEventListener('change', changed); return () => query.removeEventListener('change', changed); };
/** "Reduce motion" is on: nothing blinks. */
export const useCalm = () => useSyncExternalStore(watchCalm, () => window.matchMedia(CALM).matches, () => false);

/** 64x64 real LED dots. `draw` runs every `every` ms while you can see it, and at once when it changes. Another `scene` rolls in from the top. */
export function LedScreen({ draw, every, scene, label, className = '', children }: { draw: () => Leds; every: number; scene?: string; label: string; className?: string; children?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<LedPainter | null>(null);
  const shown = useRef<{ scene?: string; leds: Leds } | null>(null);
  useEffect(() => {
    painter.current ??= new LedPainter(canvas.current!.getContext('2d')!, CELL);
    const from = shown.current && scene !== undefined && shown.current.scene !== scene ? shown.current.leds : null;
    let row = from ? 0 : SIZE;
    let frame = 0;
    const paint = () => {
      if (document.hidden) return;
      const leds = draw();
      shown.current = { scene, leds };
      if (from && row < SIZE) {
        row += 4;
        const mixed = from.slice();
        mixed.set(leds.subarray(0, row * SIZE));
        mixed.fill(0x98d8aa, Math.min(row, SIZE - 1) * SIZE, row < SIZE ? (row + 1) * SIZE : 0);
        painter.current?.draw(mixed);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(paint);
      } else painter.current?.draw(leds);
    };
    paint();
    const timer = setInterval(paint, every);
    document.addEventListener('visibilitychange', paint);
    return () => { clearInterval(timer); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', paint); };
  }, [draw, every, scene]);
  return (
    <div className={`relative bg-[#050505] ${className}`} role="img" aria-label={label}>
      {children}
      <canvas ref={canvas} width={SIZE * CELL} height={SIZE * CELL} className="relative block w-full h-full" data-testid="led-screen" />
    </div>
  );
}

let strip: Promise<ImageData> | null = null;
function loadStrip(): Promise<ImageData> {
  strip ??= (async () => {
    const image = new Image();
    image.src = shelf.src;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: shelf.width, height: shelf.height });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, shelf.width, shelf.height);
  })();
  strip.catch(() => { strip = null; });
  return strip;
}

/** The picture of an app as LEDs, as soon as it is there. */
export function useShelf(): (app: string) => Leds | null {
  const [data, setData] = useState<ImageData | null>(null);
  useEffect(() => {
    let active = true;
    loadStrip().then((loaded) => { if (active) setData(loaded); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [cache] = useState(() => new Map<string, Leds | null>());
  return (app) => {
    if (!data) return null;
    if (!cache.has(app)) cache.set(app, shelfFace(data, app));
    return cache.get(app) ?? null;
  };
}

/** One app's picture, without any script: a window on shelf.webp. Sharp at 64, 128, 192 or 256 px. */
export function ShelfPicture({ app, className = '' }: { app: string; className?: string }) {
  const n = SHELF.indexOf(app as (typeof SHELF)[number]);
  return (
    <span aria-hidden className={`block bg-black ${className}`} style={{
      imageRendering: 'pixelated', backgroundImage: `url(${shelf.src})`, backgroundSize: `${SHELF.length * 100}% 100%`, backgroundPosition: `${(n / (SHELF.length - 1)) * 100}% 0`,
    }} />
  );
}
export const onShelf = (app: string) => (SHELF as readonly string[]).includes(app);
