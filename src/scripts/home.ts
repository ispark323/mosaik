/** Home stage: scroll position drives the dial, the mosaic and the current work. */
import { Mosaic } from './mosaic';

const INDEX_KEY = 'home:index';
const INTRO_KEY = 'home:intro';
const EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';

const session = {
  get: (key: string) => {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* private mode */
    }
  },
};

const loaded = (img: HTMLImageElement) =>
  img.complete && img.naturalWidth
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        img.loading = 'eager';
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });

let teardown: AbortController | null = null;

function setup() {
  teardown?.abort();
  teardown = null;
  const home = document.querySelector<HTMLElement>('[data-home]');
  const scroller = home?.querySelector<HTMLElement>('[data-scroller]');
  const canvas = home?.querySelector<HTMLCanvasElement>('[data-mosaic]');
  if (!home || !scroller || !canvas) return;

  teardown = new AbortController();
  const { signal } = teardown;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slides = [...scroller.querySelectorAll<HTMLElement>('[data-slide]')];
  const images = slides.map((slide) => slide.querySelector('img')!);
  const rows = [...home.querySelectorAll<HTMLElement>('[data-row]')];
  const jumps = [...home.querySelectorAll<HTMLButtonElement>('[data-jump]')];
  const number = home.querySelector<HTMLElement>('[data-number]');
  const year = home.querySelector<HTMLElement>('[data-year-label]');
  const mosaic = new Mosaic(canvas, reduced, signal);
  if (!slides.length) return;

  let active = -1;
  const activate = (index: number) => {
    const down = index >= active;
    active = index;
    session.set(INDEX_KEY, String(index));
    const slide = slides[index]!;
    scroller.parentElement?.style.setProperty('--accent', `var(--type-${slide.dataset.type})`);
    if (number) number.textContent = String(index + 1).padStart(2, '0');
    if (year) year.textContent = slide.dataset.year ?? '';
    jumps.forEach((jump, i) => jump.setAttribute('aria-current', String(i === index)));
    // Neighbours next, so scrolling never lands on an empty panel.
    for (const near of [index + 1, index - 1, index + 2]) if (images[near]) void loaded(images[near]);
    const img = images[index]!;
    void loaded(img).then(() => {
      if (active === index && !signal.aborted && img.naturalWidth) mosaic.show(img, 0.5, down ? 1 : 0);
    });
  };

  const update = () => {
    const height = scroller.clientHeight || 1;
    const progress = scroller.scrollTop / height;
    home.style.setProperty('--progress', progress.toFixed(4));
    for (const row of rows) {
      row.style.setProperty('--d', Math.abs(Number(row.dataset.row) - progress).toFixed(3));
    }
    if (!reduced) {
      images.forEach((img, i) => {
        const offset = i - progress;
        if (Math.abs(offset) < 1.05) img.style.transform = `translateY(${(-offset * 38).toFixed(2)}%)`;
      });
    }
    const index = Math.min(slides.length - 1, Math.max(0, Math.round(progress)));
    if (index !== active) activate(index);
  };

  let queued = 0;
  scroller.addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(update);
    },
    { signal, passive: true },
  );
  addEventListener('resize', update, { signal });

  const go = (index: number, smooth = true) =>
    scroller.scrollTo({
      top: Math.min(slides.length - 1, Math.max(0, index)) * scroller.clientHeight,
      behavior: smooth && !reduced ? 'smooth' : 'instant',
    });

  jumps.forEach((jump, i) =>
    jump.addEventListener(
      'click',
      () => {
        home.dataset.view = 'works';
        syncBar();
        go(i);
      },
      { signal },
    ),
  );

  // The wheel and arrow keys work wherever the pointer is, not only over the cover.
  let wheelLock = 0;
  home.addEventListener(
    'wheel',
    (e) => {
      if (scroller.contains(e.target as Node) || Math.abs(e.deltaY) < 8) return;
      const now = performance.now();
      if (now < wheelLock) return;
      wheelLock = now + 650;
      go(active + Math.sign(e.deltaY));
    },
    { signal, passive: true },
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') setMenu(false);
      const step = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (!step || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      go(active + step);
    },
    { signal },
  );

  // Label that trails the pointer over a cover.
  const cursor = home.querySelector<HTMLElement>('[data-cursor]');
  if (cursor && matchMedia('(pointer: fine)').matches) {
    const at = { x: 0, y: 0, tx: 0, ty: 0 };
    let raf = 0;
    const follow = () => {
      const k = reduced ? 1 : 0.16;
      at.x += (at.tx - at.x) * k;
      at.y += (at.ty - at.y) * k;
      cursor.style.transform = `translate(${at.x}px, ${at.y}px)`;
      raf = Math.abs(at.tx - at.x) + Math.abs(at.ty - at.y) > 0.2 ? requestAnimationFrame(follow) : 0;
    };
    scroller.addEventListener(
      'pointermove',
      (e) => {
        const box = scroller.getBoundingClientRect();
        at.tx = e.clientX - box.left + 18;
        at.ty = e.clientY - box.top + 18;
        if (!cursor.hasAttribute('data-on')) {
          at.x = at.tx;
          at.y = at.ty;
          cursor.setAttribute('data-on', '');
        }
        raf ||= requestAnimationFrame(follow);
      },
      { signal },
    );
    scroller.addEventListener('pointerleave', () => cursor.removeAttribute('data-on'), { signal });
    signal.addEventListener('abort', () => cancelAnimationFrame(raf));
  }

  // Mobile bar.
  const menu = home.querySelector<HTMLButtonElement>('[data-menu]');
  const label = home.querySelector<HTMLElement>('[data-menu-label]');
  const sheet = home.querySelector<HTMLElement>('[data-sheet]');
  const view = home.querySelector<HTMLButtonElement>('[data-view-toggle]');
  const squares = home.querySelector<HTMLElement>('[data-squares]');
  function syncBar() {
    const open = home!.hasAttribute('data-menu-open');
    const onMosaic = home!.dataset.view === 'mosaic';
    menu?.setAttribute('aria-expanded', String(open));
    view?.setAttribute('aria-pressed', String(onMosaic));
    if (sheet) sheet.inert = !open;
    if (squares) squares.inert = open;
    if (label) {
      const { close, mosaic: mosaicLabel, work } = label.dataset;
      label.textContent = (open ? close : onMosaic ? mosaicLabel : work) ?? '';
    }
  }
  function setMenu(open: boolean) {
    home!.toggleAttribute('data-menu-open', open);
    syncBar();
  }
  menu?.addEventListener('click', () => setMenu(!home.hasAttribute('data-menu-open')), { signal });
  home.querySelector('[data-veil]')?.addEventListener('click', () => setMenu(false), { signal });
  view?.addEventListener(
    'click',
    () => {
      home.dataset.view = home.dataset.view === 'mosaic' ? 'works' : 'mosaic';
      syncBar();
    },
    { signal },
  );
  syncBar();

  go(Number(session.get(INDEX_KEY)) || 0, false);
  update();
  if (matchMedia('(min-width: 901px)').matches) {
    // The row of works can jump anywhere: fetch the remaining covers once the page has settled.
    const timer = setTimeout(() => images.forEach((img) => void loaded(img)), 2500);
    signal.addEventListener('abort', () => clearTimeout(timer));
  }
  if (home.hasAttribute('data-intro')) void intro(home, scroller, images, active);
}

/** Covers pile up in the middle, then the current one opens to fill the panel. Once per visit. */
async function intro(home: HTMLElement, scroller: HTMLElement, images: HTMLImageElement[], active: number) {
  session.set(INTRO_KEY, 'done');
  const pile = [3, 2, 1].map((n) => images[(active + n) % images.length]!);
  const cards = [...new Set([...pile, images[active]!])];
  await Promise.race([Promise.all(cards.map(loaded)), new Promise((r) => setTimeout(r, 1800))]);

  const layer = document.createElement('div');
  layer.className = 'intro';
  layer.setAttribute('aria-hidden', 'true');
  scroller.parentElement!.append(layer);
  const spots = [
    [-13, -7],
    [9, 5],
    [-5, 9],
  ];
  const window_ = 'inset(31% 32% 31% 32% round 4px)';
  const plays = cards.map((img, i) => {
    const card = document.createElement('img');
    card.src = img.src;
    card.alt = '';
    layer.append(card);
    const last = i === cards.length - 1;
    const [x, y] = last ? [0, 0] : spots[i % spots.length]!;
    const move = `translate(${x}%, ${y}%)`;
    card.style.clipPath = window_;
    card.style.transform = move;
    return card.animate(
      [
        { clipPath: 'inset(50% 50% 50% 50% round 4px)', transform: `${move} scale(1.25)` },
        { clipPath: window_, transform: move },
      ],
      { duration: 700, delay: i * 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
    ).finished;
  });
  await Promise.allSettled(plays);
  const top = layer.lastElementChild!;
  await top
    .animate([{ clipPath: window_ }, { clipPath: 'inset(0% 0% 0% 0% round 0px)' }], {
      duration: 950,
      delay: 120,
      easing: EASE,
      fill: 'forwards',
    })
    .finished.catch(() => undefined);
  home.removeAttribute('data-intro');
  layer.remove();
}

document.addEventListener('astro:page-load', setup);
document.addEventListener('astro:before-swap', () => {
  teardown?.abort();
  teardown = null;
});
