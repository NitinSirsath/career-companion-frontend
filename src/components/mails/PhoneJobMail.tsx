import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import type { ConversationDetail } from '../../contracts/conversation';
import { keyDates, keyDatesNote } from '../../lib/mailThread';
import { CAREER_CONTACT, careerContact, noApplicationLine } from '../../lib/mails';
import { stepAction } from '../../lib/nextStep';
import { StatusBadge } from '../ui/ring';
import { Sheet, SheetGroup } from '../ui/sheet';
import { Tag } from '../ui/tag';
import { DeclineQuestion } from '../applications/DeclineQuestion';
import { ConversationApplication } from './ConversationApplication';
import { PhoneNextStep } from './PhoneStep';
import { ValueParts } from './ValueParts';

/*
 * A job mail's job side on a phone (owner, 13 Nov 2026, approved mock `IOS-LOOK-mock/`): the next
 * step above the conversation (its look: `PhoneStep.tsx`); the way to make the application while
 * there is none; key dates and the application behind ⓘ.
 */

/** The phone's way to make the application, right under the next step (owner, 7 Nov 2026). */
function PhoneCreateApplication({
  conversation,
  quiet,
}: {
  conversation: ConversationDetail['conversation'];
  /** The step holds the page's main button, so this one steps back (owner, 30 Nov 2026). */
  quiet: boolean;
}) {
  return (
    <section
      aria-label="Application"
      className="mt-3 flex flex-col gap-2.5 rounded-2xl bg-surface-subtle px-4 pt-3.5 pb-4 text-[15px]"
    >
      <p>{noApplicationLine(conversation)}</p>
      <ConversationApplication conversation={conversation} quiet={quiet} />
      {conversation.sameCompanyApplications.length === 0 && (
        <p className="text-[13px] text-text-tertiary">
          One tap. The details come from this mail. Later mails from the same company join it by
          themselves.
        </p>
      )}
    </section>
  );
}

/**
 * Above the conversation on a phone: the next step, and the way to make the application while
 * there is none (a probable fake offer keeps it behind ⓘ). `onReply` opens the reply, as the
 * bottom bar does.
 */
export function PhoneJobMailTop({
  detail,
  onReply,
}: {
  detail: ConversationDetail;
  onReply: () => void;
}) {
  const { conversation } = detail;
  const oneTap =
    !conversation.application &&
    conversation.link !== 'IGNORED' &&
    conversation.fakeOfferWarning === null &&
    !careerContact(conversation);
  const { application } = conversation;
  return (
    <div role="group" aria-label="About this job mail" className="pb-1.5">
      <PhoneNextStep detail={detail} onReply={onReply} />
      {oneTap && (
        <PhoneCreateApplication conversation={conversation} quiet={stepAction(detail) !== null} />
      )}
      {application?.decline && (
        // "Close the application?" right under the step (owner, 17 Nov 2026), not behind ⓘ.
        <section
          aria-label="Application"
          className="mt-3 rounded-2xl bg-surface-subtle px-4 pt-3.5 pb-4 text-[15px]"
        >
          <DeclineQuestion
            applicationId={application.id}
            decline={application.decline}
            divider={false}
          />
        </section>
      )}
    </div>
  );
}

/** The mail's application as one row that opens it. */
function ApplicationRow({
  application,
  onOpen,
}: {
  application: NonNullable<ConversationDetail['conversation']['application']>;
  onOpen: () => void;
}) {
  return (
    <Link
      to="/applications/$id"
      params={{ id: application.id }}
      onClick={onOpen}
      className="flex min-h-[56px] items-center gap-3 px-[18px] py-2.5 active:bg-surface-selected"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[17px]">{application.companyName}</span>
        {application.jobTitle && (
          <span className="truncate text-[15px] text-text-secondary">{application.jobTitle}</span>
        )}
      </span>
      <StatusBadge status={application.effectiveStatus} />
      {application.archived && <Tag color="outline">Archived</Tag>}
      <ChevronRightIcon size={18} aria-hidden="true" className="shrink-0 text-text-tertiary" />
    </Link>
  );
}

/** The dates the mails name: in the user's own time where the app could read them. */
function KeyDates({ detail }: { detail: ConversationDetail }) {
  const dates = keyDates(detail.mails, detail.conversation.request);
  if (!dates.length) return <p className="text-text-secondary">The mails name no dates.</p>;
  return (
    <>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2 text-base">
        {dates.map((date) => (
          <div key={date.label} className="contents">
            <dt className="text-text-secondary">{date.label}</dt>
            <dd className="break-words">
              <ValueParts parts={date.parts} />
              {date.state && <span className="text-text-tertiary"> · {date.state}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-text-tertiary">{keyDatesNote(dates)}</p>
    </>
  );
}

/** "About this job mail" on a phone, behind ⓘ: the key dates, and the application. */
export function PhoneJobMailInfo({
  detail,
  open,
  onOpenChange,
}: {
  detail: ConversationDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { conversation } = detail;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="About this job mail">
      <h3 className="text-[17px] font-semibold">Key dates</h3>
      <KeyDates detail={detail} />
      <SheetApplication conversation={conversation} onOpen={() => onOpenChange(false)} />
    </Sheet>
  );
}

/** The sheet's last part: the application, or why a career contact has none. */
function SheetApplication({
  conversation,
  onOpen,
}: {
  conversation: ConversationDetail['conversation'];
  onOpen: () => void;
}) {
  const heading = (text: string) => <h3 className="pt-2 text-[17px] font-semibold">{text}</h3>;
  if (careerContact(conversation))
    return (
      <>
        {heading('About this mail')}
        <p className="text-[15px]">{CAREER_CONTACT.about(conversation.sender)}</p>
      </>
    );
  const { application } = conversation;
  return (
    <>
      {heading('Application')}
      {application ? (
        <SheetGroup>
          <ApplicationRow application={application} onOpen={onOpen} />
        </SheetGroup>
      ) : (
        <ConversationApplication conversation={conversation} />
      )}
    </>
  );
}
