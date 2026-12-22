/**
 * Pointer over a cover: a 3×3 patch of mosaic tiles in the colours of the picture beneath it.
 * Like the big mosaic, it only blits from small copies and never reads pixels back.
 */
const TILES = 3;
const TILE = 24;
const GAP = 3;
const PITCH = TILE + GAP;
const SAMPLE = 96;

const copies = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function copyOf(img: HTMLImageElement) {
  const hit = copies.get(img);
  if (hit) return hit;
  if (!img.complete || !img.naturalWidth) return null;
  let source: CanvasImageSource = img;
  let out: HTMLCanvasElement | null = null;
  // Two steps, because one big reduction looks noisy in some browsers.
  for (const width of [SAMPLE * 4, SAMPLE]) {
    out = document.createElement('canvas');
    out.width = width;
    out.height = Math.max(1, Math.round((width * img.naturalHeight) / img.naturalWidth));
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, out.width, out.height);
    source = out;
  }
  if (out) copies.set(img, out);
  return out;
}

/** Follows the pointer over `area`; `current` is the cover in view. Returns a redraw for scrolling. */
export function setupLens(
  lens: HTMLCanvasElement,
  area: HTMLElement,
  current: () => HTMLImageElement | undefined,
  reduced: boolean,
  signal: AbortSignal,
) {
  const ctx = lens.getContext('2d');
  if (!ctx || !matchMedia('(pointer: fine)').matches) return () => {};

  const side = TILES * PITCH - GAP;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  lens.width = lens.height = side * ratio;
  lens.style.width = lens.style.height = `${side}px`;

  const at = { x: 0, y: 0, tx: 0, ty: 0 };
  let raf = 0;

  const draw = () => {
    if (!lens.hasAttribute('data-on')) return;
    lens.style.translate = `${at.x - side / 2}px ${at.y - side / 2}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, side, side);
    ctx.imageSmoothingEnabled = false;
    const img = current();
    const copy = img && copyOf(img);
    const { clientWidth: w, clientHeight: h } = area;
    for (let i = 0; i < TILES * TILES; i++) {
      const col = i % TILES;
      const row = Math.floor(i / TILES);
      if (i === (TILES * TILES - 1) / 2) {
        // The middle tile carries the type colour, so the patch shows on flat pictures too.
        ctx.fillStyle = getComputedStyle(lens).color;
        ctx.fillRect(col * PITCH, row * PITCH, TILE, TILE);
      } else if (copy) {
        // Undo object-fit: cover to find the pixel under this tile.
        const scale = Math.max(w / copy.width, h / copy.height);
        const x = (at.x + (col - 1) * PITCH - (w - copy.width * scale) / 2) / scale;
        const y = (at.y + (row - 1) * PITCH - (h - copy.height * scale) / 2) / scale;
        const px = Math.min(copy.width - 1, Math.max(0, Math.floor(x)));
        const py = Math.min(copy.height - 1, Math.max(0, Math.floor(y)));
        ctx.drawImage(copy, px, py, 1, 1, col * PITCH, row * PITCH, TILE, TILE);
      }
    }
  };

  const follow = () => {
    const k = reduced ? 1 : 0.2;
    at.x += (at.tx - at.x) * k;
    at.y += (at.ty - at.y) * k;
    draw();
    raf = Math.abs(at.tx - at.x) + Math.abs(at.ty - at.y) > 0.2 ? requestAnimationFrame(follow) : 0;
  };

  area.addEventListener(
    'pointermove',
    (e) => {
      const box = area.getBoundingClientRect();
      at.tx = e.clientX - box.left;
      at.ty = e.clientY - box.top;
      if (!lens.hasAttribute('data-on')) {
        at.x = at.tx;
        at.y = at.ty;
        lens.setAttribute('data-on', '');
      }
      raf ||= requestAnimationFrame(follow);
    },
    { signal },
  );
  area.addEventListener('pointerleave', () => lens.removeAttribute('data-on'), { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(raf));
  return draw;
}
