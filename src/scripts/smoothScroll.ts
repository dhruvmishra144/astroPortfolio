import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let instance: Lenis | null = null;
let teardownFn: (() => void) | null = null;

/**
 * Initializes Lenis smooth inertia scrolling synced to GSAP's ticker and
 * ScrollTrigger. No-ops under prefers-reduced-motion.
 */
export function initSmoothScroll(): (() => void) | null {
  if (teardownFn) return teardownFn;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  const lenis = new Lenis({
    duration: 1.1,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.2,
  });

  instance = lenis;
  lenis.on('scroll', ScrollTrigger.update);

  const tick = (time: number) => {
    lenis.raf(time * 1000);
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  // Route same-page anchor links through Lenis so CaseTocNav & hero CTAs glide smoothly.
  const onAnchorClick = (e: Event) => {
    const anchor = (e.target as Element | null)?.closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    const hash = anchor.getAttribute('href');
    if (!hash || hash === '#') return;
    const target = document.querySelector<HTMLElement>(hash);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target, { offset: -96 });
    history.pushState(null, '', hash);
  };
  document.addEventListener('click', onAnchorClick);

  const onResize = () => ScrollTrigger.refresh();
  window.addEventListener('resize', onResize, { passive: true });

  teardownFn = () => {
    document.removeEventListener('click', onAnchorClick);
    window.removeEventListener('resize', onResize);
    gsap.ticker.remove(tick);
    lenis.destroy();
    instance = null;
    teardownFn = null;
  };

  return teardownFn;
}

export function getLenis(): Lenis | null {
  return instance;
}
