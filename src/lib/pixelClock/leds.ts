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

/** 64x64 dots in one go: the picture is scaled up, and a mask with 4,096 round holes goes on top. */
export class LedPainter {
  private last: Uint32Array | null = null;
  private small: CanvasRenderingContext2D;
  private image: ImageData;
  private dots: Uint32Array;
  private mask: HTMLCanvasElement;

  constructor(private ctx: CanvasRenderingContext2D, private cell: number) {
    const canvas = (size: number) => Object.assign(document.createElement('canvas'), { width: size, height: size });
    this.small = canvas(SIZE).getContext('2d')!;
    this.image = this.small.createImageData(SIZE, SIZE);
    this.dots = new Uint32Array(this.image.data.buffer);
    this.mask = canvas(SIZE * cell);
    const holes = this.mask.getContext('2d')!;
    holes.fillStyle = '#050505';
    holes.fillRect(0, 0, SIZE * cell, SIZE * cell);
    holes.globalCompositeOperation = 'destination-out';
    holes.beginPath();
    for (let i = 0; i < SIZE * SIZE; i++) {
      const x = (i % SIZE + 0.5) * cell;
      const y = (Math.floor(i / SIZE) + 0.5) * cell;
      holes.moveTo(x + cell * 0.42, y);
      holes.arc(x, y, cell * 0.42, 0, Math.PI * 2);
    }
    holes.fill();
  }

  draw(colors: Uint32Array) {
    const { ctx, cell, last } = this;
    let same = last !== null;
    for (let i = 0; i < colors.length; i++) {
      const c = colors[i];
      if (last && last[i] === c) continue;
      same = false;
      // 0xRRGGBB to the canvas's ABGR. A dark LED is still a little visible.
      this.dots[i] = c === 0 ? 0xff161616 : (0xff000000 | (c & 0xff) << 16 | (c & 0xff00) | (c >> 16 & 0xff)) >>> 0;
    }
    if (same) return;
    this.last = colors;
    this.small.putImageData(this.image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.small.canvas, 0, 0, SIZE * cell, SIZE * cell);
    ctx.drawImage(this.mask, 0, 0);
  }
}
