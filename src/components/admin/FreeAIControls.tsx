import { useState } from 'react';
import { problem, useRetryFreeAI, useSwitchFreeAI } from '../../api/admin';
import type { AdminOverview } from '../../contracts/admin';
import { accountsWord } from '../../lib/admin';
import {
  freeAIAccounts,
  freeAIStatus,
  retryResult,
  waitingSummary,
  type FreeAITone,
} from '../../lib/adminAI';
import { cn } from '../../lib/utils';
import { PlainRow, PlainSection } from '../phone/PlainList';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { InlineNotification } from '../ui/notification';
import { Sheet } from '../ui/sheet';
import { FreeAIMoney } from './FreeAIMoney';

// The owner's free AI controls (owner, 13 Dec 2026): Try free AI now right after a top-up, and the
// switch on top of FREE_AI_ENABLED. Laptops show them in a panel, phones on Admin › Free AI.

const TONE: Record<FreeAITone, string> = {
  ok: 'text-ok',
  yellow: 'text-tag-yellow',
  red: 'text-danger-text',
  grey: 'text-text-secondary',
};

const turnOffText = (overview: AdminOverview) =>
  `The mails of the ${accountsWord(freeAIAccounts(overview.accounts))} on it wait until you turn it on, and new users cannot pick it. Nothing is lost.`;

function tryLabel(pending: boolean, failed: boolean, short: boolean) {
  if (pending) return 'Trying…';
  if (failed) return 'Try again';
  return short ? 'Try now' : 'Try free AI now';
}

/** Try now in a Needs a look row. */
export function TryFreeAIButton() {
  const retry = useRetryFreeAI();
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={retry.isPending}
      title={retry.error ? problem(retry.error) : undefined}
      onClick={() => retry.mutate()}
    >
      {tryLabel(retry.isPending, !!retry.error, true)}
    </Button>
  );
}

function TurnOffDialog({
  overview,
  onClose,
  onTurnedOff,
}: {
  overview: AdminOverview;
  onClose: () => void;
  onTurnedOff: () => void;
}) {
  const turn = useSwitchFreeAI();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Turn the free AI off?</DialogTitle>
          <DialogDescription>{turnOffText(overview)}</DialogDescription>
        </DialogHeader>
        {turn.error && <InlineNotification kind="error">{problem(turn.error)}</InlineNotification>}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={turn.isPending}
            onClick={() =>
              turn.mutate(true, {
                onSuccess: () => {
                  onTurnedOff();
                  onClose();
                },
              })
            }
          >
            {turn.isPending ? 'Turning off…' : 'Turn off'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Laptops: the free AI in one panel: its state, the waiting mails, what it cost on OpenRouter, and
 * Try free AI now and Turn off or on.
 */
export function FreeAIPanel({ overview }: { overview: AdminOverview }) {
  const status = freeAIStatus(overview);
  const retry = useRetryFreeAI();
  const turnOn = useSwitchFreeAI();
  const [confirming, setConfirming] = useState(false);
  const failed = retry.error ?? turnOn.error;
  return (
    <section aria-label="Free AI" className="panel p-4 text-sm">
      <h2 className="mb-2 text-xs font-semibold text-text-secondary">Free AI</h2>
      <p className={cn('font-medium', TONE[status.tone])}>{status.label}</p>
      <p className="mt-0.5 leading-5 text-text-secondary">{status.detail}</p>
      <p className="mt-2 leading-5 text-text-secondary">{waitingSummary(overview.accounts)}</p>
      <FreeAIMoney />
      {(status.canRetry || status.switchTo) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {status.canRetry && (
            <Button
              size="sm"
              variant="secondary"
              loading={retry.isPending}
              onClick={() => retry.mutate()}
            >
              {tryLabel(retry.isPending, !!retry.error, false)}
            </Button>
          )}
          {status.switchTo === 'off' && (
            <Button size="sm" variant="danger-ghost" onClick={() => setConfirming(true)}>
              Turn off
            </Button>
          )}
          {status.switchTo === 'on' && (
            <Button
              size="sm"
              variant="secondary"
              loading={turnOn.isPending}
              onClick={() => turnOn.mutate(false, { onSuccess: () => retry.reset() })}
            >
              {turnOn.isPending ? 'Turning on…' : 'Turn on'}
            </Button>
          )}
        </div>
      )}
      {retry.data !== undefined && (
        <p role="status" className="mt-2 text-xs leading-[18px] text-text-secondary">
          {retryResult(retry.data)}
        </p>
      )}
      {failed && (
        <InlineNotification kind="error" className="mt-2">
          {problem(failed)}
        </InlineNotification>
      )}
      {confirming && (
        <TurnOffDialog
          overview={overview}
          onClose={() => setConfirming(false)}
          // A note about an earlier try would read as current next to "Switched off".
          onTurnedOff={() => retry.reset()}
        />
      )}
    </section>
  );
}

/** Phones: Try now at the right of a Needs a look row, as blue words. */
export function PhoneTryAction() {
  const retry = useRetryFreeAI();
  return (
    <button
      type="button"
      onClick={() => retry.mutate()}
      disabled={retry.isPending}
      className="cursor-pointer text-[14.5px] font-semibold text-link disabled:opacity-50"
    >
      {tryLabel(retry.isPending, !!retry.error, true)}
    </button>
  );
}

function TurnOffSheet({
  overview,
  open,
  onOpenChange,
  onTurnedOff,
}: {
  overview: AdminOverview;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTurnedOff: () => void;
}) {
  const turn = useSwitchFreeAI();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Turn the free AI off?">
      <p className="px-0.5 text-[14px] leading-[1.4] text-text-secondary">
        {turnOffText(overview)}
      </p>
      {turn.error && <InlineNotification kind="error">{problem(turn.error)}</InlineNotification>}
      <button
        type="button"
        disabled={turn.isPending}
        onClick={() =>
          turn.mutate(true, {
            onSuccess: () => {
              onTurnedOff();
              onOpenChange(false);
            },
          })
        }
        className="mt-1 h-12 cursor-pointer rounded-full bg-late text-base font-semibold text-white transition-[opacity,scale] duration-200 active:scale-[1.02] disabled:cursor-default disabled:opacity-40"
      >
        {turn.isPending ? 'Turning off…' : 'Turn off'}
      </button>
    </Sheet>
  );
}

/** Phones (Admin › Free AI): the same state and controls as plain rows. */
export function PhoneFreeAI({ overview }: { overview: AdminOverview }) {
  const status = freeAIStatus(overview);
  const retry = useRetryFreeAI();
  const turnOn = useSwitchFreeAI();
  const [confirming, setConfirming] = useState(false);
  return (
    <PlainSection label="Free AI" className="mt-3">
      <PlainRow detail={status.detail} value={status.label}>
        State
      </PlainRow>
      <PlainRow>{waitingSummary(overview.accounts)}</PlainRow>
      {status.canRetry && (
        <PlainRow
          tone="blue"
          onClick={() => retry.mutate()}
          detail={retry.error ? problem(retry.error) : undefined}
        >
          {tryLabel(retry.isPending, !!retry.error, false)}
        </PlainRow>
      )}
      {/* Its own row: the Try row goes away once the pause has ended. */}
      {retry.data !== undefined && <PlainRow>{retryResult(retry.data)}</PlainRow>}
      {status.switchTo === 'off' && (
        <PlainRow tone="red" onClick={() => setConfirming(true)}>
          Turn off…
        </PlainRow>
      )}
      {status.switchTo === 'on' && (
        <PlainRow
          tone="blue"
          onClick={() => turnOn.mutate(false, { onSuccess: () => retry.reset() })}
          detail={turnOn.error ? problem(turnOn.error) : undefined}
        >
          {turnOn.isPending ? 'Turning on…' : 'Turn on'}
        </PlainRow>
      )}
      <TurnOffSheet
        overview={overview}
        open={confirming}
        onOpenChange={setConfirming}
        onTurnedOff={() => retry.reset()}
      />
    </PlainSection>
  );
}
