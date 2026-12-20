/**
 * Smooth scroll (Lenis) + scroll reveals (GSAP ScrollTrigger).
 * Loaded only on wide screens without reduced motion (see motion.ts).
 */
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let lenis: Lenis | null = null;
gsap.ticker.add((time) => lenis?.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

export function setup(enabled: boolean) {
  ScrollTrigger.getAll().forEach((trigger) => trigger.kill());

  if (!enabled) {
    lenis?.destroy();
    lenis = null;
    return;
  }

  if (!lenis) {
    lenis = new Lenis({ autoRaf: false });
    lenis.on('scroll', ScrollTrigger.update);
  } else {
    lenis.resize();
  }

  gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el, i) => {
    gsap.from(el, {
      y: 48,
      opacity: 0,
      duration: 0.9,
      delay: (i % 4) * 0.06,
      ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 92%', once: true },
    });
  });
  ScrollTrigger.refresh();
}
