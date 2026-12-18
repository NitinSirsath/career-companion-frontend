import { useState, type ReactNode } from 'react';
import { useAppMode, useTestAccount } from '../../api/appMode';
import { showsGoogleWarning } from '../../lib/googleWarning';
import { GoogleSteps, type GoogleStep } from './GoogleSteps';

/**
 * Before any button leaves for Google's Gmail screen (owner, 18 Dec 2026): two steps in a dialog,
 * why Google warns and what to tap there, then on to Google. `leave(go)` is the button's click;
 * put `steps` anywhere in the same part. In the mail sandbox there is no Google screen, so `go`
 * runs at once.
 */
export function useGoogleSteps(): { leave: (go: () => void) => void; steps: ReactNode } {
  const explains = showsGoogleWarning(useAppMode(), useTestAccount());
  const [go, setGo] = useState<(() => void) | null>(null);
  const [step, setStep] = useState<GoogleStep>('why');
  const leave = (next: () => void) => {
    if (!explains) return next();
    setStep('why');
    setGo(() => next);
  };
  const steps = (
    <GoogleSteps
      open={go !== null}
      step={step}
      onStep={setStep}
      onClose={() => setGo(null)}
      onGo={() => go?.()}
    />
  );
  return { leave, steps };
}
