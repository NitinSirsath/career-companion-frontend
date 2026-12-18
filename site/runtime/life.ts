import { noMotion } from './motion.ts';

/*
 * Small life on every page (owner, 17-18 Dec 2026): a soft light follows the pointer over the lined
 * frames (`.lg`, `.st-grid`), brightening their hairlines. Off under reduced motion, `?static` and touch.
 * The page cross-fade between pages is CSS only (site/styles/life.css).
 */

/** The pointer's place in the window, written on the frame under it (the light is drawn from there). */
export function startLife(): void {
  if (noMotion || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let last: PointerEvent | null = null;
  let queued = 0;
  const place = () => {
    queued = 0;
    const frame = (last?.target as Element | null)?.closest?.<HTMLElement>('.lg, .st-grid');
    if (!frame || !last) return;
    frame.style.setProperty('--vx', `${last.clientX}px`);
    frame.style.setProperty('--vy', `${last.clientY}px`);
  };
  document.addEventListener(
    'pointermove',
    (e) => {
      last = e;
      queued ||= requestAnimationFrame(place);
    },
    { passive: true },
  );
}
