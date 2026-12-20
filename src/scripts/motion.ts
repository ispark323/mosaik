/**
 * Entry point for scroll motion. GSAP + Lenis (~50KB gz) are fetched only on wide
 * screens without prefers-reduced-motion; mobile gets native scroll and no reveals.
 */
const QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';
let impl: Promise<typeof import('./motion-impl')> | null = null;

document.addEventListener('astro:page-load', () => {
  const enabled = window.matchMedia(QUERY).matches;
  if (!enabled && !impl) return;
  impl ??= import('./motion-impl');
  void impl.then((m) => m.setup(enabled));
});
