/** Mobile menu bar. `root` carries data-menu-open and, on the home, data-view. */
export function setupBar(root: HTMLElement, signal: AbortSignal) {
  const menu = root.querySelector<HTMLButtonElement>('[data-menu]');
  const label = root.querySelector<HTMLElement>('[data-menu-label]');
  const sheet = root.querySelector<HTMLElement>('[data-sheet]');
  const view = root.querySelector<HTMLButtonElement>('[data-view-toggle]');
  const squares = root.querySelector<HTMLElement>('[data-squares]');

  const sync = () => {
    const open = root.hasAttribute('data-menu-open');
    const onMosaic = root.dataset.view === 'mosaic';
    menu?.setAttribute('aria-expanded', String(open));
    view?.setAttribute('aria-pressed', String(onMosaic));
    if (sheet) sheet.inert = !open;
    if (squares) squares.inert = open;
    if (label) {
      const { close, mosaic, current } = label.dataset;
      label.textContent = (open ? close : onMosaic ? mosaic : current) ?? '';
    }
  };
  const setMenu = (open: boolean) => {
    root.toggleAttribute('data-menu-open', open);
    sync();
  };

  menu?.addEventListener('click', () => setMenu(!root.hasAttribute('data-menu-open')), { signal });
  root.querySelector('[data-veil]')?.addEventListener('click', () => setMenu(false), { signal });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false), { signal });
  view?.addEventListener(
    'click',
    () => {
      root.dataset.view = root.dataset.view === 'mosaic' ? 'works' : 'mosaic';
      sync();
    },
    { signal },
  );
  sync();
  return { sync };
}
