import { ArrowDownIcon, ExternalLinkIcon, ReplyIcon } from 'lucide-react';
import type { ConversationRequest } from '../../contracts/conversation';
import { showMail } from '../../lib/jobStep';
import { openLinkedInChat } from '../../lib/linkedInMessage';
import { requestTitle } from '../../lib/mails';
import type { StepAction, StepTone } from '../../lib/nextStep';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { Ring } from '../ui/ring';
import { useLinkedInChat } from './useLinkedInChat';

/*
 * The parts of the Next step's look (owner, 30 Nov 2026, mock `NEXTSTEP-mock/`, "A+"), the same
 * on phones and laptops: its ring, the line on top, the words, and the one main button.
 */

/**
 * The ring before the step: amber while it needs the user, red once overdue, a dashed grey one
 * while it waits on them (a green check read as done), a check once done, dim while missed.
 */
export function StepRing({ tone, size }: { tone: StepTone; size: number }) {
  if (tone === 'done') return <Ring kind="offer" size={size} />;
  if (tone === 'missed') return <Ring kind="todo" size={size} className="opacity-55" />;
  const color = {
    needs: 'text-ring-assessment',
    late: 'text-late',
    waiting: 'text-text-secondary',
  }[tone];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      data-ring={tone}
      className={cn('shrink-0', color)}
    >
      <circle
        cx="8"
        cy="8"
        r="6.6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeDasharray={tone === 'waiting' ? '2.6 2.3' : undefined}
      />
    </svg>
  );
}

/** "Needs you · Due Wed, 11:59 PM · in 2 days": the state in bold, red once overdue. */
export function StepTopLine({
  parts,
  tone,
  className,
}: {
  parts: string[];
  tone: StepTone;
  className?: string;
}) {
  const [state, ...when] = parts;
  return (
    <p
      className={cn(
        'flex flex-wrap items-center gap-x-1.5',
        tone === 'late' ? 'text-late' : 'text-text-secondary',
        className,
      )}
    >
      <span className={cn('font-semibold', tone !== 'late' && 'text-text-primary')}>{state}</span>
      {when.map((part) => (
        <span key={part} className="contents">
          <span aria-hidden="true" className="text-text-tertiary">
            ·
          </span>
          <span>{part}</span>
        </span>
      ))}
    </p>
  );
}

/**
 * What to do, in the AI's words, and the one thing to know in grey under it. On the page the grey
 * part keeps to two lines (`clamp`); the sheet shows all of it. `write` writes the words in once,
 * when the step first shows and needs the user.
 */
export function StepWords({
  asked,
  quiet,
  write,
  clamp,
  className,
  detailClassName,
}: {
  asked: ConversationRequest;
  /** Waiting, done or missed: grey words. */
  quiet: boolean;
  write: boolean;
  clamp: boolean;
  className?: string;
  detailClassName?: string;
}) {
  return (
    <>
      <p className={cn('break-words', quiet && 'text-text-secondary', className)}>
        <span className={cn(write && 'edge-write')}>{requestTitle(asked)}</span>
      </p>
      {asked.detail && (
        <p
          className={cn(
            'break-words text-text-secondary',
            clamp && 'line-clamp-2',
            write && 'edge-rise',
            detailClassName,
          )}
        >
          {asked.detail}
        </p>
      )}
    </>
  );
}

/**
 * "Reply on LinkedIn" opens the chat that LinkedIn's mail points to; until the mail is read from
 * Gmail, it shows that mail, whose own Reply goes there too.
 */
function LinkedInStepButton({ action }: { action: Extract<StepAction, { kind: 'linkedin' }> }) {
  const chat = useLinkedInChat(action.threadId);
  return (
    <Button
      className="max-w-full rounded-full"
      onClick={() => (chat ? openLinkedInChat(chat) : showMail(action.messageId))}
    >
      <ExternalLinkIcon size={16} aria-hidden="true" />
      <span className="truncate">{action.label}</span>
    </Button>
  );
}

/**
 * The step's one main button: Reply opens the reply box; "Show Hooli's mail" scrolls to the mail
 * that holds the link; "Reply on LinkedIn" opens the chat. While it shows, the page's other big
 * buttons step back (owner, 30 Nov 2026).
 */
export function StepMainButton({
  action,
  onReply,
  rise,
  className,
}: {
  action: StepAction;
  onReply: () => void;
  rise: boolean;
  className?: string;
}) {
  if (action.kind === 'linkedin')
    return (
      <div className={cn('flex', rise && 'edge-rise', className)}>
        <LinkedInStepButton action={action} />
      </div>
    );
  const reply = action.kind === 'reply';
  return (
    <div className={cn('flex', rise && 'edge-rise', className)}>
      <Button
        className="max-w-full rounded-full"
        onClick={() => (reply ? onReply() : showMail(action.messageId))}
      >
        {reply ? (
          <ReplyIcon size={16} aria-hidden="true" />
        ) : (
          <ArrowDownIcon size={16} aria-hidden="true" />
        )}
        <span className="truncate">{action.label}</span>
      </Button>
    </div>
  );
}
