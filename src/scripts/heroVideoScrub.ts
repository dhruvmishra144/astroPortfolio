import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

type ThemeMode = 'day' | 'night';

interface SequenceState {
  frames: (HTMLImageElement | null)[];
  started: boolean;
}

const pad3 = (n: number): string => String(n).padStart(3, '0');

/**
 * Order frame indices in strided passes (every 8th, 4th, 2nd, then remaining)
 * so fast early scrolling always has nearby frames ready while detail fills in.
 */
function buildPriorityOrder(count: number): number[] {
  const seen = new Set<number>();
  const order: number[] = [];
  const push = (idx: number) => {
    if (idx >= 0 && idx < count && !seen.has(idx)) {
      seen.add(idx);
      order.push(idx);
    }
  };

  push(0);
  push(count - 1);
  for (const step of [8, 4, 2, 1]) {
    for (let i = 0; i < count; i += step) push(i);
  }
  return order;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cw: number,
  ch: number,
  posX = 0.5,
  posY = 0.45,
  zoom = 1.03
): void {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih || !cw || !ch) return;

  const scale = Math.max(cw / iw, ch / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (cw - dw) * posX;
  const dy = (ch - dh) * posY;

  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(img, dx, dy, dw, dh);
}

/**
 * Drives the homepage hero 2-beat ScrollTrigger sequence over a pre-extracted
 * WebP frame canvas for both light ('day') and dark ('night') themes.
 */
export function initHeroVideoScrub(stage: HTMLElement): (() => void) | null {
  const canvas = stage.querySelector<HTMLCanvasElement>('[data-hero-canvas]');
  if (!canvas) return null;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const frameCount = Math.max(1, Number(stage.dataset.frameCount || '90'));
  const beat1 = stage.querySelector<HTMLElement>('[data-hero-beat1]');
  const beat2 = stage.querySelector<HTMLElement>('[data-hero-beat2]');
  const scrollHint = stage.querySelector<HTMLElement>('[data-hero-scroll-hint]');

  const sequences: Record<ThemeMode, SequenceState> = {
    day: { frames: new Array(frameCount).fill(null), started: false },
    night: { frames: new Array(frameCount).fill(null), started: false },
  };

  let activeTheme: ThemeMode = document.documentElement.dataset.theme === 'dark' ? 'night' : 'day';
  let currentIndex = 0;
  let lastDrawnKey = '';
  let disposed = false;

  const findNearestLoaded = (theme: ThemeMode, target: number): HTMLImageElement | null => {
    const frames = sequences[theme].frames;
    if (frames[target]) return frames[target];
    for (let offset = 1; offset < frameCount; offset++) {
      if (target - offset >= 0 && frames[target - offset]) return frames[target - offset];
      if (target + offset < frameCount && frames[target + offset]) return frames[target + offset];
    }
    return null;
  };

  const render = (force = false) => {
    if (disposed) return;
    const img = findNearestLoaded(activeTheme, currentIndex);
    if (!img) return;

    const key = `${activeTheme}:${img.dataset.idx}:${canvas.width}x${canvas.height}`;
    if (!force && key === lastDrawnKey) return;
    lastDrawnKey = key;

    const isNarrow = canvas.width < canvas.height * 1.1;
    // Anchor slightly right on narrower viewports so the subject stays centered
    drawCover(ctx, img, canvas.width, canvas.height, isNarrow ? 0.64 : 0.5, 0.45, 1.03);
    stage.classList.add('is-canvas-ready');
  };

  const startLoadingSequence = (theme: ThemeMode) => {
    const seq = sequences[theme];
    if (seq.started) return;
    seq.started = true;

    const queue = buildPriorityOrder(frameCount);
    let cursor = 0;
    const CONCURRENCY = 6;

    const pump = () => {
      if (disposed) return;
      while (cursor < queue.length) {
        const idx = queue[cursor++];
        const img = new Image();
        img.decoding = 'async';
        img.dataset.idx = String(idx);
        img.onload = () => {
          if (disposed) return;
          seq.frames[idx] = img;
          if (theme === activeTheme) {
            if (idx === 0 || Math.abs(idx - currentIndex) <= 3 || !lastDrawnKey) {
              render(true);
            }
          }
          if (cursor < queue.length) pump();
        };
        img.onerror = () => {
          if (!disposed && cursor < queue.length) pump();
        };
        img.src = `/hero/${theme}/f-${pad3(idx + 1)}.webp`;
        return;
      }
    };

    for (let i = 0; i < CONCURRENCY; i++) pump();
  };

  const syncCanvasSize = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(rect.width * dpr));
    const h = Math.max(2, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      render(true);
    }
  };

  syncCanvasSize();
  const ro = new ResizeObserver(syncCanvasSize);
  ro.observe(canvas);

  const onThemeChange = () => {
    activeTheme = document.documentElement.dataset.theme === 'dark' ? 'night' : 'day';
    startLoadingSequence(activeTheme);
    render(true);
  };
  window.addEventListener('themechange', onThemeChange);

  // Kick off active theme frames immediately (respecting reduced-motion)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    // Only load frame 001 for the active theme under reduced motion
    const img = new Image();
    img.dataset.idx = '0';
    img.onload = () => {
      sequences[activeTheme].frames[0] = img;
      render(true);
    };
    img.src = `/hero/${activeTheme}/f-001.webp`;

    return () => {
      disposed = true;
      ro.disconnect();
      window.removeEventListener('themechange', onThemeChange);
    };
  }

  startLoadingSequence(activeTheme);

  const proxy = { frame: 0 };
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;
    // Scrub video sequence across the sticky runway on desktop, or until hero exits on mobile
    gsap.to(proxy, {
      frame: frameCount - 1,
      ease: 'none',
      scrollTrigger: {
        trigger: stage,
        start: 'top top',
        end: () => (isDesktop() ? 'bottom bottom' : 'bottom top'),
        scrub: 0.45,
        invalidateOnRefresh: true,
        onUpdate: () => {
          const next = Math.min(frameCount - 1, Math.max(0, Math.round(proxy.frame)));
          if (next !== currentIndex) {
            currentIndex = next;
            render();
          }
        },
      },
    });
  });

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (!disposed) ScrollTrigger.refresh();
    });
  }

  mm.add('(prefers-reduced-motion: no-preference) and (min-width: 768px)', () => {
    if (scrollHint) {
      gsap.to(scrollHint, {
        autoAlpha: 0,
        y: -10,
        ease: 'none',
        scrollTrigger: {
          trigger: stage,
          start: 'top top',
          end: '14% top',
          scrub: true,
        },
      });
    }

    if (beat1) {
      gsap.fromTo(
        beat1,
        { autoAlpha: 1, y: 0 },
        {
          autoAlpha: 0,
          y: -32,
          ease: 'power1.in',
          scrollTrigger: {
            trigger: stage,
            start: '12% top',
            end: '44% top',
            scrub: true,
            invalidateOnRefresh: true,
          },
        }
      );
    }

    if (beat2) {
      gsap.fromTo(
        beat2,
        { autoAlpha: 0, y: 26 },
        {
          autoAlpha: 1,
          y: 0,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: stage,
            start: '54% top',
            end: '80% top',
            scrub: true,
            invalidateOnRefresh: true,
          },
        }
      );
    }
  });

  return () => {
    disposed = true;
    mm.revert();
    ro.disconnect();
    window.removeEventListener('themechange', onThemeChange);
  };
}
