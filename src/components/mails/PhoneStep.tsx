import { useState } from 'react';
import { CircleCheckIcon, MailIcon, RotateCcwIcon } from 'lucide-react';
import { useSetRequestState } from '../../api/conversations';
import { useReanalyzing } from '../../api/reanalysis';
import type { ConversationDetail, ConversationRequest } from '../../contracts/conversation';
import { reopenNote, showMail, stepNote, stepSource } from '../../lib/jobStep';
import {
  FAKE_OFFER,
  closesByHand,
  fakeOfferStep,
  requestPastDue,
  requestTitle,
  scheduleLine,
} from '../../lib/mails';
import { MISSED, missedNote } from '../../lib/missed';
import {
  onLinkedIn,
  stepAction,
  stepLight,
  stepLit,
  stepShortNote,
  stepTone,
  stepTopLine,
  type StepTone,
} from '../../lib/nextStep';
import { isOfflineError } from '../../lib/offline';
import { cn } from '../../lib/utils';
import { EdgeLight } from '../ui/edge-light';
import { InlineNotification } from '../ui/notification';
import { Ring } from '../ui/ring';
import { Sheet, SheetAction, SheetGroup } from '../ui/sheet';
import { showToast } from '../ui/toast';
import { FakeOfferTag } from './FakeOffer';
import { PhoneAiRead } from './MailMessageCard';
import { ReadingReply } from './StepParts';
import { StepMainButton, StepRing, StepTopLine, StepWords } from './StepLook';
import { ReanalyzeLine } from '../reanalysis/ReanalyzeLine';

/*
 * The Next step on a phone (owner, 30 Nov 2026, mock `NEXTSTEP-mock/phone.html`, "A+"): the line
 * on top, the step in full, one main button, and a light round it while it needs the user. A tap
 * on the step opens its sheet. The AI's reading of the mail sits under it.
 */

/**
 * The step's other actions: "Still open" first while it is missed, "I did this" or Reopen, and the
 * mail that asks or closed it.
 */
function StepActions({ detail, onClose }: { detail: ConversationDetail; onClose: () => void }) {
  const { conversation } = detail;
  const change = useSetRequestState(conversation.key);
  const asked = conversation.request!;
  const title = requestTitle(asked);
  const source = stepSource(detail);
  const setState = (state: 'DONE' | 'OPEN', toast: string) =>
    change.mutate(
      { emailId: asked.emailId, state },
      {
        onSuccess: () => {
          onClose();
          showToast(toast);
        },
      },
    );
  const canDo = asked.state === 'OPEN' && closesByHand(asked) && !fakeOfferStep(conversation);
  return (
    <>
      {change.isError && !isOfflineError(change.error) && (
        <InlineNotification kind="error">
          Could not update: {change.error.message}
        </InlineNotification>
      )}
      <SheetGroup>
        {asked.missed && (
          <SheetAction
            icon={<RotateCcwIcon size={22} aria-hidden="true" />}
            disabled={change.isPending}
            onClick={() => setState('OPEN', `${MISSED.stillOpen}: ${title}`)}
          >
            {MISSED.stillOpen}
          </SheetAction>
        )}
        {canDo && (
          <SheetAction
            icon={<CircleCheckIcon size={22} aria-hidden="true" />}
            disabled={change.isPending}
            onClick={() => setState('DONE', `Done: ${title}`)}
          >
            I did this
          </SheetAction>
        )}
        {asked.state !== 'OPEN' && (
          <SheetAction
            icon={<RotateCcwIcon size={22} aria-hidden="true" />}
            disabled={change.isPending}
            onClick={() => setState('OPEN', `Reopened: ${title}`)}
          >
            Reopen
          </SheetAction>
        )}
        {source && (
          <SheetAction
            icon={<MailIcon size={22} aria-hidden="true" />}
            onClick={() => {
              onClose();
              // After the sheet has gone, so the page can scroll.
              window.setTimeout(() => showMail(source.messageId), 300);
            }}
          >
            {source.label}
          </SheetAction>
        )}
      </SheetGroup>
    </>
  );
}

/** Under the step's actions: why a missed step left the list, else what closes or reopens it. */
function sheetNote(asked: ConversationRequest, linkedIn: boolean): string | null {
  if (asked.missed) return missedNote(asked.missed);
  return stepNote(asked, requestPastDue(asked), true, linkedIn) ?? reopenNote(asked);
}

/** The line on top, or "Probably fake" for a fake offer's safe step. */
function TopLine({
  detail,
  tone,
  long,
}: {
  detail: ConversationDetail;
  tone: StepTone;
  long: boolean;
}) {
  if (fakeOfferStep(detail.conversation)) return <FakeOfferTag />;
  return (
    <StepTopLine
      parts={stepTopLine(detail, long)}
      tone={tone}
      className={long ? 'text-[14px] leading-5' : 'text-[13.5px] leading-[18px]'}
    />
  );
}

/** Everything about the step: the line on top, all its words, and the less common actions. */
function StepSheet({
  detail,
  open,
  onOpenChange,
}: {
  detail: ConversationDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const asked = detail.conversation.request!;
  const fake = fakeOfferStep(detail.conversation);
  const tone = stepTone(asked);
  const note = fake ? FAKE_OFFER.stepNote : sheetNote(asked, onLinkedIn(detail));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Next step">
      <div className="flex items-center gap-2">
        <StepRing tone={tone} size={15} />
        <TopLine detail={detail} tone={tone} long />
      </div>
      <div className="flex flex-col gap-1">
        <StepWords
          asked={asked}
          quiet={!stepLit(tone, fake)}
          write={false}
          clamp={false}
          className="text-[19px] leading-[25px]"
          detailClassName="text-[17px] leading-[23px]"
        />
      </div>
      <ReadingReply detail={detail} />
      <StepActions detail={detail} onClose={() => onOpenChange(false)} />
      {note && <p className="text-[13px] leading-[18px] text-text-tertiary">{note}</p>}
    </Sheet>
  );
}

/**
 * The AI's read under the step; while Reanalyze reads, its line takes that place, and when it
 * stopped, its reason shows under the read (owner, 19 Nov 2026, mock P3 and P5).
 */
function PhoneStepReading({ detail }: { detail: ConversationDetail }) {
  const target = { kind: 'conversation' as const, key: detail.conversation.key };
  const running = useReanalyzing(target);
  return (
    <>
      {!running && <PhoneAiRead detail={detail} />}
      <div className="-mx-4 pr-[18px] pl-[46px] empty:hidden">
        <ReanalyzeLine target={target} className="pb-3.5 text-[13.5px] leading-[18px]" />
      </div>
    </>
  );
}

/** "Next step", in the page's section heading look (mock #2). */
function StepHeading() {
  return <h2 className="px-0.5 pt-1 pb-2 text-[18px] leading-6 font-bold">Next step</h2>;
}

/** The step's box: as wide as the page's text, with room for the light round it. */
const BOX = '-mx-3 rounded-[14px]';
const INSIDE = 'bg-background px-[14px] py-2';

/** With nothing asked, the row only says so; while Read again reads, the soft white light runs. */
function NothingNeeded({ detail, rereading }: { detail: ConversationDetail; rereading: boolean }) {
  return (
    <EdgeLight tone="work" on={rereading} className={BOX}>
      <p className={cn(INSIDE, 'flex items-center gap-[11px] text-[15px] text-text-secondary')}>
        <Ring kind="todo" size={17} />
        <span className="min-w-0 flex-1">
          {scheduleLine(detail.conversation) ?? 'Nothing needed from you'}
        </span>
      </p>
    </EdgeLight>
  );
}

export function PhoneNextStep({
  detail,
  onReply,
}: {
  detail: ConversationDetail;
  onReply: () => void;
}) {
  const { conversation } = detail;
  const [open, setOpen] = useState(false);
  const rereading = useReanalyzing({ kind: 'conversation', key: conversation.key });
  const asked = conversation.request;
  if (!asked)
    return (
      <section aria-label="Next step">
        <StepHeading />
        <NothingNeeded detail={detail} rereading={rereading} />
        <PhoneStepReading detail={detail} />
      </section>
    );
  const tone = stepTone(asked);
  const lit = stepLit(tone, fakeOfferStep(conversation));
  const action = stepAction(detail);
  const note = stepShortNote(detail);
  return (
    <section aria-label="Next step">
      <StepHeading />
      <EdgeLight tone={stepLight(tone, rereading)} on={lit || rereading} className={BOX}>
        <div className={cn(INSIDE, lit && 'edge-open')}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`Next step: ${requestTitle(asked)}. ${stepTopLine(detail).join(', ')}`}
            className="flex w-full cursor-pointer gap-[11px] text-left active:opacity-60"
          >
            <span className="mt-[3px]">
              <StepRing tone={tone} size={17} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <TopLine detail={detail} tone={tone} long={false} />
              <StepWords
                asked={asked}
                quiet={!lit}
                write={lit}
                clamp
                className="mt-[3px] text-[17px] leading-[23px] font-medium"
                detailClassName="mt-1 text-[15px] leading-[21px]"
              />
            </span>
          </button>
          {action && (
            <div className="pl-[28px]">
              <StepMainButton action={action} onReply={onReply} rise={lit} className="mt-3" />
              {note && (
                <p className="edge-rise mt-2 text-[13px] leading-[18px] text-text-tertiary">
                  {note}
                </p>
              )}
            </div>
          )}
        </div>
      </EdgeLight>
      <PhoneStepReading detail={detail} />
      <StepSheet detail={detail} open={open} onOpenChange={setOpen} />
    </section>
  );
}
