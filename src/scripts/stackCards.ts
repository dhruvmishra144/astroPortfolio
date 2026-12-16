import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Animates a sticky-stacking card deck using GSAP ScrollTrigger scrub.
 * As each subsequent card rises to cover the previous card, the covered card
 * scales back slightly and dims so the depth of the stack reads clearly.
 */
export function initStackCards(containerSelector = '[data-stack-cards]'): (() => void) | null {
  const containers = gsap.utils.toArray<HTMLElement>(containerSelector);
  if (!containers.length) return null;

  const mm = gsap.matchMedia();

  mm.add(
    '(prefers-reduced-motion: no-preference) and (min-height: 580px)',
    () => {
      containers.forEach((container) => {
        const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-stack-card]'));
        const section = container.closest('section');
        const counter = section?.querySelector<HTMLElement>('[data-stack-counter]');
        const total = cards.length;
        if (total < 2) return;

        cards.forEach((card, index) => {
          const next = cards[index + 1];

          if (counter) {
            const label = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
            ScrollTrigger.create({
              trigger: card,
              start: 'top 55%',
              end: 'bottom 45%',
              onEnter: () => {
                counter.textContent = label;
              },
              onEnterBack: () => {
                counter.textContent = label;
              },
            });
          }

          if (!next) return;

          const depth = total - 1 - index;
          const targetScale = Math.max(0.9, 1 - depth * 0.025);

          gsap.fromTo(
            card,
            { scale: 1, opacity: 1, y: 0 },
            {
              scale: targetScale,
              opacity: 0.78,
              y: -8,
              transformOrigin: 'top center',
              ease: 'none',
              scrollTrigger: {
                trigger: next,
                start: 'top 82%',
                end: 'top 28%',
                scrub: 0.35,
                invalidateOnRefresh: true,
              },
            }
          );
        });
      });
    }
  );

  return () => mm.revert();
}
