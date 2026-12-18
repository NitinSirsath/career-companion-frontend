import { useState } from 'react';
import { GOOGLE_STEPS } from '../../lib/googleWarning';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { CoreListJoin } from './CoreListJoin';
import { GoogleScreenPicture, ReviewPicture } from './GooglePictures';

export type GoogleStep = 'why' | 'taps';
const ORDER: readonly GoogleStep[] = ['why', 'taps'];

/** "Step 1 of 2" and its two lines, the one reached filled in. */
function StepLine({ step }: { step: GoogleStep }) {
  const at = ORDER.indexOf(step);
  return (
    <div className="mb-4 flex items-center gap-3 pr-10">
      <span className="text-xs text-text-tertiary tabular-nums">
        Step {at + 1} of {ORDER.length}
      </span>
      <span className="flex gap-1.5" aria-hidden="true">
        {ORDER.map((name, i) => (
          <i
            key={name}
            className={cn(
              'h-[3px] w-7 rounded-full transition-colors duration-240',
              i <= at ? 'bg-text-primary' : 'bg-border-default',
            )}
          />
        ))}
      </span>
    </div>
  );
}

/** Step 1: NorthList is not verified, and why, in the owner's words; and the core list. */
function Why({ onNext }: { onNext: () => void }) {
  const words = GOOGLE_STEPS.why;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{words.title}</DialogTitle>
        <DialogDescription>{words.sub}</DialogDescription>
      </DialogHeader>
      <ReviewPicture />
      <div className="mt-5 flex flex-col gap-2.5 text-sm">
        {words.reason.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <div className="mt-5">
        <CoreListJoin />
      </div>
      <DialogFooter>
        <Button onClick={onNext}>{words.next}</Button>
      </DialogFooter>
    </>
  );
}

/** Step 2: what to tap on Google's screen, shown on a picture of it. */
function Taps({ onBack, onGo }: { onBack: () => void; onGo: () => void }) {
  const words = GOOGLE_STEPS.taps;
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{words.title}</DialogTitle>
        <DialogDescription>{words.sub}</DialogDescription>
      </DialogHeader>
      <GoogleScreenPicture />
      <ol className="mt-5 flex flex-col gap-2.5 text-sm">
        {words.steps.map((line, i) => (
          <li key={line} className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-5 shrink-0 place-items-center rounded-full bg-text-primary text-[11px] font-semibold text-background"
            >
              {i + 1}
            </span>
            {line}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-[18px] text-text-secondary">{words.after}</p>
      <DialogFooter>
        <Button variant="secondary" disabled={leaving} onClick={onBack}>
          {words.back}
        </Button>
        <Button
          loading={leaving}
          onClick={() => {
            // The page leaves for Google: the button stays busy until it does.
            setLeaving(true);
            onGo();
          }}
        >
          {words.go}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * The two steps before Google's Gmail screen, in a dialog (on phones a sheet): why Google warns,
 * then what to tap there. `onGo` leaves for Google. Opened by `useGoogleSteps`.
 */
export function GoogleSteps({
  open,
  step,
  onStep,
  onClose,
  onGo,
}: {
  open: boolean;
  step: GoogleStep;
  onStep: (step: GoogleStep) => void;
  onClose: () => void;
  onGo: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <StepLine step={step} />
        {step === 'why' ? (
          <Why onNext={() => onStep('taps')} />
        ) : (
          <Taps onBack={() => onStep('why')} onGo={onGo} />
        )}
      </DialogContent>
    </Dialog>
  );
}
