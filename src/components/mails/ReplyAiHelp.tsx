import { useId, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Menu } from '@base-ui/react/menu';
import { ArrowUpIcon, ChevronDownIcon } from 'lucide-react';
import type { ReplyDraftRequest } from '../../contracts/conversation';
import { IMPROVE_CHOICES, type DraftProblem } from '../../lib/replyDraft';
import { cn } from '../../lib/utils';
import { AiIcon } from '../ui/ai-icon';
import { Button } from '../ui/button';
import { EdgeLight } from '../ui/edge-light';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { InlineNotification } from '../ui/notification';
import { ITEM_CLASS, POPUP_CLASS } from '../ui/select';
import type { DraftKind } from './useAiDraft';

/** What the reply box needs to offer AI help: the conversation and its newest mail's choices. */
export interface ReplyAi {
  conversationKey: string;
  /** Up to three short replies from the newest mail's AI read; empty when none. */
  choices: string[];
  /** The model that reads this conversation, in words, for "Writing…"; null when unknown. */
  model: string | null;
}

/**
 * While the AI writes or improves: the box is locked and says so, in the app's grey AI look, with
 * the soft white light running round it until the text is in (owner, 30 Nov 2026).
 */
export function WritingDraft({
  model,
  kind,
  onStop,
}: {
  model: string | null;
  kind: DraftKind;
  onStop: () => void;
}) {
  return (
    <EdgeLight tone="work" on className="rounded-lg">
      <div
        role="status"
        className="flex min-h-32 items-start justify-between gap-3 rounded-lg border border-border-default bg-layer-hover px-4 py-3 text-sm"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-text-secondary">{model ?? 'AI'} ·</span>
          <span className="ai-shimmer">
            {kind === 'improve'
              ? 'Improving your reply'
              : 'Writing your reply from the whole conversation'}
          </span>
        </span>
        <Button type="button" size="sm" variant="secondary" onClick={onStop}>
          Stop
        </Button>
      </div>
    </EdgeLight>
  );
}

/** Why the last AI call did not work, and where to fix it. */
export function ProblemLine({ problem }: { problem: DraftProblem }) {
  return (
    <InlineNotification kind="warning">
      {problem.text}{' '}
      {problem.link && (
        <Link to="/ai" className="text-link">
          {problem.link}
        </Link>
      )}
    </InlineNotification>
  );
}

/** The newest mail's reply choices, one button each; on a phone side by side in one row to swipe. */
function ChoiceButtons({
  choices,
  onPick,
}: {
  choices: string[];
  onPick: (choice: string) => void;
}) {
  if (!choices.length) return null;
  return (
    // Phones: the row runs to the box's edges and fades at the right, so more to swipe shows.
    <div className="flex flex-wrap gap-2 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] max-md:[scrollbar-width:none]">
      {choices.map((choice) => (
        <Button
          key={choice}
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => onPick(choice)}
          className="shrink-0 rounded-full max-md:h-10 max-md:border-transparent max-md:bg-surface-raised max-md:px-4 max-md:text-[15px]"
        >
          {choice}
        </Button>
      ))}
    </div>
  );
}

/** "Tell AI what to say…": an optional line for the AI, written with the arrow or Enter. */
function AskLine({
  phone,
  hint,
  onHint,
  onFocus,
  onWrite,
}: {
  phone: boolean;
  hint: string;
  onHint: (hint: string) => void;
  onFocus: (focused: boolean) => void;
  onWrite: () => void;
}) {
  const id = useId();
  const typed = !!hint.trim();
  return (
    <div className="relative">
      <Label htmlFor={id} className="sr-only">
        Tell AI what to say (optional)
      </Label>
      <AiIcon
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-secondary"
      />
      <Input
        id={id}
        value={hint}
        maxLength={200}
        placeholder={
          phone ? 'Tell AI what to say…' : 'Tell AI what to say, like "I\'m free Tue after 3"…'
        }
        className={cn(
          'pl-9',
          phone
            ? 'h-11 rounded-2xl bg-surface-raised pr-12 text-base'
            : 'h-9 rounded-lg pr-10 text-sm',
        )}
        onChange={(event) => onHint(event.target.value)}
        onFocus={() => onFocus(true)}
        onBlur={() => onFocus(false)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          onWrite();
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Write with AI"
        onClick={onWrite}
        className={cn('absolute top-0 right-0 hover:bg-transparent', phone ? 'size-11' : 'size-9')}
      >
        <span
          className={cn(
            'flex items-center justify-center rounded-full transition-colors duration-150',
            phone ? 'size-8' : 'size-7',
            typed ? 'bg-action-primary text-on-accent' : 'bg-layer-hover text-text-secondary',
          )}
        >
          <ArrowUpIcon size={phone ? 18 : 16} strokeWidth={2.4} aria-hidden="true" />
        </span>
      </Button>
    </div>
  );
}

/**
 * Under the empty reply (owner, 1 Dec 2026, `REPLY-MERGE-mock/`): the AI's reply choices and "Tell
 * AI what to say…". They go away once the user starts typing. On a phone the choices step aside
 * while the line is in use, so it has room. With no AI set up, one line says where to choose it.
 */
export function AiStart({
  ai,
  notSetUp,
  phone,
  onAsk,
}: {
  ai: ReplyAi;
  notSetUp: boolean;
  phone: boolean;
  onAsk: (body: ReplyDraftRequest) => void;
}) {
  const [hint, setHint] = useState('');
  const [hintFocus, setHintFocus] = useState(false);
  if (notSetUp)
    return (
      <p className={cn('pb-2 text-xs text-text-secondary', !phone && 'px-4')}>
        Set up AI to get help writing.{' '}
        <Link to="/ai" className="text-link">
          Choose how mails are read
        </Link>
      </p>
    );
  const withHint = (body: { choice?: string }) => ({
    ...body,
    ...(hint.trim() ? { hint: hint.trim() } : {}),
  });
  const hideChoices = phone && (hintFocus || !!hint.trim());
  return (
    <div
      role="group"
      aria-label="Start with AI"
      className={cn('flex flex-col gap-2', phone ? 'pb-2' : 'px-4 pb-3')}
    >
      {!hideChoices && (
        <ChoiceButtons choices={ai.choices} onPick={(choice) => onAsk(withHint({ choice }))} />
      )}
      <AskLine
        phone={phone}
        hint={hint}
        onHint={setHint}
        onFocus={setHintFocus}
        onWrite={() => onAsk(withHint({}))}
      />
    </div>
  );
}

/**
 * "Improve" once the reply has text (owner, 1 Dec 2026): a small menu that grows from its button,
 * with three ways to rewrite the user's reply. On a phone it ends the tool bar above the keyboard;
 * on a laptop it sits before Send.
 */
export function ImproveMenu({
  phone,
  onPick,
}: {
  phone: boolean;
  onPick: (how: (typeof IMPROVE_CHOICES)[number]['how']) => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        className={cn(
          'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full font-semibold text-text-primary transition-colors duration-70 ease-standard',
          phone
            ? 'h-[34px] bg-[var(--glass-pill)] px-3 text-[14px]'
            : 'h-8 border border-border-default bg-layer px-3 text-sm hover:bg-layer-hover data-popup-open:bg-layer-hover',
        )}
      >
        <AiIcon size={phone ? 15 : 16} aria-hidden="true" />
        Improve
        {!phone && <ChevronDownIcon size={14} aria-hidden="true" className="text-text-secondary" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="end" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup
            className={cn(POPUP_CLASS, phone ? 'phone-type min-w-60 rounded-[18px]' : 'min-w-52')}
          >
            {IMPROVE_CHOICES.map((choice) => (
              <Menu.Item
                key={choice.how}
                onClick={() => onPick(choice.how)}
                className={cn(
                  ITEM_CLASS,
                  'flex-col items-start justify-center gap-0',
                  phone && 'min-h-11 text-[17px]',
                )}
              >
                {choice.label}
                {choice.note && (
                  <span className={cn('text-text-secondary', phone ? 'text-[13px]' : 'text-xs')}>
                    {choice.note}
                  </span>
                )}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
