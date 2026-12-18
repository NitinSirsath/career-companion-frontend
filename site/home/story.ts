import { noMotion } from '../runtime/motion.ts';

/** The header's height: the pinned stage sits right under it. */
const HEADER = 64;
/** How far through the pinned stretch steps 2, 3 and 4 start. */
const CUTS = [0.2, 0.47, 0.74];
/** Pinning needs room: the steps beside the stage, and the whole stage in the window. */
const ROOM = '(min-width: 1024px) and (min-height: 680px)';
/** The step where the reply is written in Gmail. */
const REPLY_STEP = 2;
/** A natural typing speed, and the wait for the reply's row to show before the first letter. */
const TYPE_MS = 1000 / 16;
const TYPE_WAIT = 700;

/**
 * "One mail, start to finish" (owner, 19 Nov 2026; pinned since 17 Dec 2026).
 * On a laptop the stage stays in place while the page scrolls through the story's four steps: the step in
 * view is lit on the left and the two windows show that moment (the reply types itself in); scrolling back
 * up undoes it.
 * Where there is no room (phones, short windows) the story plays in once, as before, and the replay button
 * plays it again. Reduced motion and `?static` show the end at once.
 */
export function startStory(): void {
  const st = document.querySelector<HTMLElement>('[data-story]');
  if (!st) return;
  const play = () => {
    st.classList.remove('play', 'end');
    void st.offsetWidth;
    st.classList.add(noMotion ? 'end' : 'play');
  };
  st.querySelector('[data-story-replay]')?.addEventListener('click', play);
  if (noMotion) return st.classList.add('end');

  const section = st.closest<HTMLElement>('[data-pin]');
  const roomy = matchMedia(ROOM);
  let unpin: (() => void) | null = null;
  let played = false;
  new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || unpin || played) return;
      played = true;
      play();
    },
    { threshold: 0.45 },
  ).observe(st);
  const choose = () => {
    if (section && roomy.matches) {
      unpin ??= pin(section, st);
      return;
    }
    if (!unpin) return;
    unpin();
    unpin = null;
    played = true;
    st.classList.add('end');
  };
  roomy.addEventListener('change', choose);
  choose();
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Pins the stage and ties the story's steps to the scroll; returns how to undo it. */
function pin(section: HTMLElement, st: HTMLElement): () => void {
  const track = section.querySelector<HTMLElement>('.pn-track');
  if (!track) return () => {};
  const parts = [...st.querySelectorAll<HTMLElement>('[data-at]')];
  const steps = [...section.querySelectorAll<HTMLElement>('.pn-steps li')];
  document.documentElement.classList.add('pin');
  st.classList.remove('play', 'end');
  st.classList.add('pinned');

  const reply = typed(st.querySelector<HTMLElement>('[data-typed]'));
  let step = -1;
  const show = (n: number) => {
    if (n === step) return;
    // Scrolling down into the reply's step types it; from anywhere else it is already written
    if (n === REPLY_STEP && step === REPLY_STEP - 1) reply.type();
    else reply.whole();
    step = n;
    st.dataset.step = String(n);
    parts.forEach((el) => el.classList.toggle('on', Number(el.dataset.at) <= n));
    steps.forEach((li, i) => {
      li.toggleAttribute('data-on', i === n);
      li.toggleAttribute('data-done', i < n);
      li.querySelector('button')?.toggleAttribute('aria-current', i === n);
    });
  };
  const room = () => track.offsetHeight - (innerHeight - HEADER);
  let queued = 0;
  const read = () => {
    queued = 0;
    const through = clamp((HEADER - track.getBoundingClientRect().top) / room());
    show(CUTS.filter((cut) => through >= cut).length);
  };
  const onScroll = () => {
    queued ||= requestAnimationFrame(read);
  };
  const go = (e: Event) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-step-go]');
    if (!button) return;
    const n = Number(button.dataset.stepGo);
    const from = n ? CUTS[n - 1] : 0;
    const to = CUTS[n] ?? 1;
    const top =
      scrollY + track.getBoundingClientRect().top - HEADER + room() * (from + (to - from) * 0.4);
    scrollTo({ top, behavior: 'smooth' });
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  section.addEventListener('click', go);
  read();

  return () => {
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onScroll);
    section.removeEventListener('click', go);
    document.documentElement.classList.remove('pin');
    st.classList.remove('pinned');
    delete st.dataset.step;
    parts.forEach((el) => el.classList.remove('on'));
    reply.whole();
  };
}

/**
 * A line that can type itself in. The words still to come stay in place, unseen, so the line keeps its
 * room and nothing around it moves; the caret shows only while it types.
 */
function typed(line: HTMLElement | null): { type: () => void; whole: () => void } {
  if (!line) return { type: () => {}, whole: () => {} };
  const text = line.textContent ?? '';
  line.innerHTML = '<span></span><i class="ty-caret"></i><span class="ty-rest"></span>';
  const [done, , rest] = [...line.children];
  let timers: number[] = [];
  const draw = (n: number, typing: boolean) => {
    done.textContent = text.slice(0, n);
    rest.textContent = text.slice(n);
    line.classList.toggle('typing', typing);
  };
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const whole = () => {
    stop();
    draw(text.length, false);
  };
  const type = () => {
    stop();
    draw(0, false);
    for (let n = 0; n <= text.length; n++)
      timers.push(window.setTimeout(() => draw(n, n < text.length), TYPE_WAIT + n * TYPE_MS));
  };
  whole();
  return { type, whole };
}
