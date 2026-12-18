import { useEffect, useState } from 'react';
import { LockIcon, TriangleAlertIcon } from 'lucide-react';
import { GOOGLE_SCREEN, GOOGLE_STEPS, type ReviewRowKind } from '../../lib/googleWarning';
import type { RingKind } from '../../lib/statusTags';
import { Ring } from '../ui/ring';
import './google-steps.css';

/** The app's own status rings: a check for done, half for the step it waits at, empty for later. */
const REVIEW_RING: Record<ReviewRowKind, RingKind> = {
  done: 'offer',
  now: 'assessment',
  later: 'applied',
};

/** Step 1's picture: how far Google's review of NorthList is. The words beside it say the same. */
export function ReviewPicture() {
  const { title, rows } = GOOGLE_STEPS.why.review;
  return (
    <div className="gs-stage" aria-hidden="true">
      <div className="gs-card gs-rise">
        <div className="gs-review-title">{title}</div>
        {rows.map((row) => (
          <div key={row.label} className="gs-review-row" data-kind={row.kind}>
            <Ring kind={REVIEW_RING[row.kind]} size={15} />
            <b>{row.label}</b>
            <small>{row.value}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The beats of step 2's picture, and how long each holds: the ring waits on Advanced, the press,
 * the opened part with the ring on the link, the press, and a rest before it starts again.
 */
const BEATS = [
  { beat: 'advanced', ms: 1700 },
  { beat: 'press-advanced', ms: 260 },
  { beat: 'go', ms: 2100 },
  { beat: 'press-go', ms: 260 },
  { beat: 'rest', ms: 1700 },
] as const;
type Beat = (typeof BEATS)[number]['beat'];
const OPEN: readonly Beat[] = ['go', 'press-go', 'rest'];

/** Runs through the beats again and again; with Reduce Motion it stays on the opened screen. */
function useBeat(): Beat {
  const [at, setAt] = useState(0);
  const still =
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (still) return undefined;
    const timer = setTimeout(() => setAt((at + 1) % BEATS.length), BEATS[at].ms);
    return () => clearTimeout(timer);
  }, [at, still]);
  return still ? 'go' : BEATS[at].beat;
}

/** One thing to tap in the picture, with its number from the list under it. */
function Tap({ number, state, children }: { number: 1 | 2; state: string; children: string }) {
  return (
    <span
      className="gs-tap"
      data-now={state === 'now' || undefined}
      data-press={state === 'press' || undefined}
      data-done={state === 'done' || undefined}
    >
      <em>{number}</em>
      <span>{children}</span>
    </span>
  );
}

const tapState = (beat: Beat, wait: Beat, press: Beat, still: boolean) => {
  if (beat === press) return 'press';
  if (beat === wait || still) return 'now';
  return BEATS.findIndex((b) => b.beat === beat) > BEATS.findIndex((b) => b.beat === press)
    ? 'done'
    : 'idle';
};

/**
 * Step 2's picture: Google's own screen, small, with the two taps shown one after the other.
 * Decorative; the numbered list under it says the same.
 */
export function GoogleScreenPicture() {
  const beat = useBeat();
  const open = OPEN.includes(beat);
  return (
    <div className="gs-stage" data-tall="" aria-hidden="true">
      <div className="gs-card" data-open={open || undefined}>
        <div className="gs-bar">
          <i />
          <i />
          <i />
          <div className="gs-url">
            <LockIcon size={9} />
            {GOOGLE_SCREEN.address}
          </div>
        </div>
        <div className="gs-screen">
          <div className="gs-screen-title">
            <TriangleAlertIcon size={15} />
            {GOOGLE_SCREEN.title}
          </div>
          <div className="gs-lines">
            <i />
            <i style={{ width: '72%' }} />
          </div>
          <div className="gs-actions">
            <Tap number={1} state={tapState(beat, 'advanced', 'press-advanced', false)}>
              {GOOGLE_SCREEN.advanced}
            </Tap>
            <span className="gs-safety">{GOOGLE_SCREEN.safety}</span>
          </div>
          <div className="gs-more">
            <div>
              <div className="gs-more-in">
                <Tap number={2} state={tapState(beat, 'go', 'press-go', false)}>
                  {GOOGLE_SCREEN.go}
                </Tap>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
