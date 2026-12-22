/** Pages other than the home: the menu bar, and a mosaic of the cover in view (or of a few in turn). */
import { setupBar } from './bar';
import { loaded, Mosaic } from './mosaic';

const CYCLE_MS = 4200;

let teardown: AbortController | null = null;

function setup() {
  teardown?.abort();
  teardown = null;
  const page = document.querySelector<HTMLElement>('[data-page]');
  if (!page) return;
  teardown = new AbortController();
  const { signal } = teardown;
  setupBar(page, signal);

  const canvas = page.querySelector<HTMLCanvasElement>('canvas[data-mosaic]');
  if (!canvas) return;
  // Not shown on small screens: do not fetch covers for it until there is room.
  const wide = matchMedia('(min-width: 901px)');
  if (wide.matches) startMosaic(page, canvas, signal);
  else wide.addEventListener('change', () => startMosaic(page, canvas, signal), { signal, once: true });
}

function startMosaic(page: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mosaic = new Mosaic(canvas, reduced, signal);
  let wanted: HTMLImageElement | null = null;
  const show = async (img: HTMLImageElement) => {
    if (wanted === img) return;
    wanted = img;
    await loaded(img);
    if (wanted === img && !signal.aborted && img.naturalWidth) mosaic.show(img, 0.5, 1);
  };

  if (canvas.dataset.covers) {
    const urls = JSON.parse(canvas.dataset.covers) as string[];
    const images: HTMLImageElement[] = [];
    let index = 0;
    const next = () => {
      const i = index++ % urls.length;
      if (!images[i]) {
        images[i] = new Image();
        images[i].src = urls[i]!;
      }
      void show(images[i]);
    };
    if (!urls.length) return;
    next();
    if (reduced || urls.length < 2) return;
    const timer = setInterval(() => !document.hidden && next(), CYCLE_MS);
    signal.addEventListener('abort', () => clearInterval(timer));
    return;
  }

  // The tile crossing the middle of the screen; the first one until then.
  const tiles = [...page.querySelectorAll<HTMLElement>('[data-tile]')];
  const image = (tile?: Element) => tile?.querySelector('img');
  const first = image(tiles[0]);
  if (first) void show(first);
  const seen = new IntersectionObserver(
    (entries) => {
      const img = image(entries.find((entry) => entry.isIntersecting)?.target);
      if (img) void show(img);
    },
    { rootMargin: '-50% 0px -50% 0px' },
  );
  tiles.forEach((tile) => seen.observe(tile));
  signal.addEventListener('abort', () => seen.disconnect());
}

document.addEventListener('astro:page-load', setup);
document.addEventListener('astro:before-swap', () => {
  teardown?.abort();
  teardown = null;
});
