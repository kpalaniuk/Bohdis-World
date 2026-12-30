// Draws PixelOS's 64x64 bitmap as round LEDs, like the real panel.
export const SIZE = 64;

/** The 16 PixelOS colors: 0-F in an app's ICON (PAL16 in pixelos/gfx.py). */
export const PAL16 = [
  '#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFFFFF',
  '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#0060FF', '#29ADFF', '#FF77A8', '#FFCCAA',
];

export function cssColor(rgb: number): string {
  return `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Colours per pixel for one frame (0xRRGGBB). Exported for tests and the smoke check. */
export function frameColors(pixels: Uint8Array, palette: number[]): Uint32Array {
  const out = new Uint32Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) out[i] = palette[pixels[i]] ?? 0;
  return out;
}

export class LedPainter {
  private last: Uint32Array | null = null;
  constructor(private ctx: CanvasRenderingContext2D, private cell: number) {}

  reset() { this.last = null; }

  draw(colors: Uint32Array) {
    const { ctx, cell } = this;
    const r = cell * 0.42;
    if (!this.last) {
      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, SIZE * cell, SIZE * cell);
    }
    for (let i = 0; i < colors.length; i++) {
      const c = colors[i];
      if (this.last && this.last[i] === c) continue;
      const x = (i % SIZE) * cell;
      const y = Math.floor(i / SIZE) * cell;
      ctx.fillStyle = '#050505';
      ctx.fillRect(x, y, cell, cell);
      ctx.fillStyle = c === 0 ? '#161616' : cssColor(c);
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
    this.last = colors;
  }
}
