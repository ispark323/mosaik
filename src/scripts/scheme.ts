/** Light/dark switch. Any [data-scheme-toggle] button flips it; the choice is remembered. */
const root = document.documentElement;

function apply(light: boolean) {
  if (light) root.dataset.scheme = 'light';
  else delete root.dataset.scheme;
  for (const button of document.querySelectorAll('[data-scheme-toggle]')) {
    button.setAttribute('aria-pressed', String(light));
  }
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-bg').trim());
}

function stored(): boolean {
  try {
    return localStorage.getItem('scheme') === 'light';
  } catch {
    return false;
  }
}

document.addEventListener('click', (e) => {
  if (!(e.target as Element | null)?.closest('[data-scheme-toggle]')) return;
  const light = root.dataset.scheme !== 'light';
  apply(light);
  try {
    localStorage.setItem('scheme', light ? 'light' : 'dark');
  } catch {
    /* private mode: the choice lasts for this page only */
  }
});
// View Transitions replace the attributes on <html>.
document.addEventListener('astro:after-swap', () => apply(stored()));
document.addEventListener('astro:page-load', () => apply(root.dataset.scheme === 'light'));
