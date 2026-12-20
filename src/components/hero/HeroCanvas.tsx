/**
 * Loads the 3D scene only on wide screens without reduced motion.
 * Everyone else keeps the static fallback rendered by Hero.astro (three.js is never downloaded).
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import type { TypeCounts } from '../../lib/content/types';

const HeroScene = lazy(() => import('./HeroScene'));
const QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';

export default function HeroCanvas({ counts }: { counts: TypeCounts }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  if (!enabled) return null;
  return (
    <Suspense fallback={null}>
      <HeroScene counts={counts} />
    </Suspense>
  );
}
