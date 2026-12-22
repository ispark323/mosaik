/**
 * Draws an image as a grid of tiles that flip over to the next image in a wave.
 * Tiles are blitted from a tiny downscaled copy, never read back, so covers on
 * another origin (R2) work without CORS headers.
 */
const COLS = 20;
const ROWS = 25;
const FLIP_MS = 620;
const SPREAD_MS = 780;
const GAP = 0.1;

type Source = HTMLCanvasElement | null;

interface Tile {
  from: Source;
  to: Source;
  start: number;
}

/** Resolves once an image has loaded or failed; starts lazy ones. */
export const loaded = (img: HTMLImageElement) =>
  img.complete && img.naturalWidth
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        img.loading = 'eager';
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });

export class Mosaic {
  private ctx: CanvasRenderingContext2D | null;
  private tiles: Tile[] = Array.from({ length: COLS * ROWS }, () => ({ from: null, to: null, start: 0 }));
  private cache = new Map<string, HTMLCanvasElement>();
  private raf = 0;
  private pointer = { x: -99, y: -99, pull: 0, on: false };
  private nextIdle = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private reduced: boolean,
    signal: AbortSignal,
  ) {
    this.ctx = canvas.getContext('2d');
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const box = canvas.getBoundingClientRect();
        this.pointer.x = ((e.clientX - box.left) / box.width) * COLS;
        this.pointer.y = ((e.clientY - box.top) / box.height) * ROWS;
        this.pointer.on = true;
      },
      { signal },
    );
    canvas.addEventListener('pointerleave', () => (this.pointer.on = false), { signal });
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(canvas);
    signal.addEventListener('abort', () => {
      resize.disconnect();
      cancelAnimationFrame(this.raf);
    });
  }

  /** Flip to an image that has finished loading. The wave starts at (x, y), both 0..1. */
  show(img: HTMLImageElement, x = 0.5, y = 0.5) {
    const next = this.shrink(img);
    const now = performance.now();
    this.tiles.forEach((tile, i) => {
      const done = now > tile.start + FLIP_MS / 2;
      tile.from = done ? tile.to : tile.from;
      tile.to = next;
      const dx = (i % COLS) / COLS - x;
      const dy = Math.floor(i / COLS) / ROWS - y;
      tile.start = this.reduced ? 0 : now + Math.hypot(dx, dy) * SPREAD_MS + Math.random() * 160;
    });
    this.nextIdle = now + 2200;
    this.draw(now);
  }

  private shrink(img: HTMLImageElement): HTMLCanvasElement {
    const hit = this.cache.get(img.src);
    if (hit) return hit;
    // Two steps, because one big reduction looks noisy in some browsers.
    const step = (source: CanvasImageSource, sw: number, sh: number, w: number, h: number) => {
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingQuality = 'high';
        const scale = Math.max(w / sw, h / sh);
        ctx.drawImage(source, (w - sw * scale) / 2, (h - sh * scale) / 2, sw * scale, sh * scale);
      }
      return out;
    };
    const mid = step(img, img.naturalWidth || 4, img.naturalHeight || 5, COLS * 6, ROWS * 6);
    const small = step(mid, mid.width, mid.height, COLS, ROWS);
    this.cache.set(img.src, small);
    return small;
  }

  private resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * ratio);
    this.canvas.height = Math.round(this.canvas.clientHeight * ratio);
    if (this.canvas.width) this.draw(performance.now());
  }

  private draw = (now: number) => {
    cancelAnimationFrame(this.raf);
    const { ctx, canvas, pointer } = this;
    // Hidden (mobile, other view): stop. The ResizeObserver starts it again.
    if (!ctx || !canvas.width) return;

    const cell = canvas.width / COLS;
    const size = cell * (1 - GAP);
    pointer.pull += ((pointer.on ? 1 : 0) - pointer.pull) * 0.12;

    if (now > this.nextIdle && !this.reduced) {
      const tile = this.tiles[Math.floor(Math.random() * this.tiles.length)]!;
      if (now > tile.start + FLIP_MS) {
        tile.from = tile.to;
        tile.start = now;
      }
      this.nextIdle = now + 90;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    this.tiles.forEach((tile, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const t = Math.min(1, Math.max(0, (now - tile.start) / FLIP_MS));
      const eased = t * t * (3 - 2 * t);
      const source = eased < 0.5 ? tile.from : tile.to;
      if (!source) return;
      const near =
        Math.exp(-((col + 0.5 - pointer.x) ** 2 + (row + 0.5 - pointer.y) ** 2) / 7) * pointer.pull;
      const h = size * (1 - near * 0.62);
      const w = h * Math.abs(Math.cos(eased * Math.PI));
      ctx.drawImage(source, col, row, 1, 1, (col + 0.5) * cell - w / 2, (row + 0.5) * cell - h / 2, w, h);
    });
    if (!this.reduced) this.raf = requestAnimationFrame(this.draw);
  };
}
