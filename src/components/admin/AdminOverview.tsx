import type { ReactNode } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { useSentMessages } from '../../api/messages';
import type { AdminAccount, AdminOverview } from '../../contracts/admin';
import { accountCounts, count, dayLabel, type LookItem, type LookTone } from '../../lib/admin';
import { accountState, STATE_TONE_CLASS } from '../../lib/adminAccounts';
import { accountName, lastSentLabel } from '../../lib/adminPhone';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { ResumeButton } from './AdminAccounts';
import { CallsChart } from './CallsChart';
import { FreeAIPanel, TryFreeAIButton } from './FreeAIControls';
import type { AdminView } from './useAdminView';

/** A small grey heading over a part of the page, with grey words or a link after it. */
export function SectionTitle({
  title,
  note,
  end,
}: {
  title: string;
  note?: string;
  end?: ReactNode;
}) {
  return (
    <div className="mt-7 mb-1.5 flex items-baseline justify-between gap-3 first:mt-0">
      <h2 className="flex items-baseline gap-2 text-xs font-semibold text-text-secondary">
        {title}
        {note && <span className="font-medium">{note}</span>}
      </h2>
      {end}
    </div>
  );
}

/** A request is an empty ring; a problem is a red dot, a warning a yellow one. */
const DOT: Record<LookTone, string> = {
  blue: 'border-[1.5px] border-text-secondary',
  red: 'bg-danger-text',
  yellow: 'bg-tag-yellow',
};

/** One thing to look at, and the button that deals with it or shows the accounts it is about. */
function LookRow({ item, view }: { item: LookItem; view: AdminView }) {
  return (
    <li className="flex items-start gap-3 border-b border-border-subtle py-2.5 pr-1 pl-2.5 text-sm">
      <span
        aria-hidden="true"
        className={cn('mt-[6px] size-[9px] shrink-0 rounded-full', DOT[item.tone])}
      />
      <div className="min-w-0 flex-1">
        <p className={cn(item.tone === 'red' && 'text-danger-text')}>{item.title}</p>
        <p className="leading-5 break-words text-text-secondary">{item.detail}</p>
        {item.resume && (
          <p className="mt-0.5 leading-5 break-words">&ldquo;{item.resume.text}&rdquo;</p>
        )}
      </div>
      {item.resume && (
        <>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => view.go({ tab: view.tab, account: item.resume?.account.id })}
          >
            Open
          </Button>
          <ResumeButton account={item.resume.account} />
        </>
      )}
      {item.retryFreeAI && <TryFreeAIButton />}
      {item.showAccounts && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => view.go({ tab: 'accounts', filter: 'look' })}
        >
          Show accounts
        </Button>
      )}
    </li>
  );
}

function NeedsALook({ items, view }: { items: LookItem[]; view: AdminView }) {
  if (!items.length)
    return (
      <p className="flex items-start gap-3 border-y border-border-subtle py-2.5 pl-2.5 text-sm">
        <span aria-hidden="true" className="mt-[6px] size-[9px] shrink-0 rounded-full bg-ok" />
        <span className="text-text-secondary">
          <span className="block text-text-primary">All good.</span>
          No paused AI, waiting mails, failing syncs, unread mails, key problems or limits reached.
        </span>
      </p>
    );
  return (
    <ul className="border-t border-border-subtle">
      {items.map((item) => (
        <LookRow key={item.key} item={item} view={view} />
      ))}
    </ul>
  );
}

/** The four numbers in one line between two thin lines; the first shows how full the beta is. */
function Numbers({ overview }: { overview: AdminOverview }) {
  const counts = accountCounts(overview.accounts);
  const limit = overview.betaUserLimit;
  const callsToday = overview.aiCallsByDay[overview.aiCallsByDay.length - 1]?.calls ?? 0;
  const numbers: { label: string; value: ReactNode; note: string; share?: number }[] = [
    {
      label: 'Accounts',
      value: (
        <>
          {count(counts.real)}
          {limit > 0 && (
            <span className="text-sm font-medium text-text-tertiary"> / {count(limit)}</span>
          )}
        </>
      ),
      note:
        limit > 0 ? `${count(Math.max(0, limit - counts.real))} beta places left` : 'No beta limit',
      share: limit > 0 ? Math.min(1, counts.real / limit) : undefined,
    },
    {
      label: 'Gmail connected',
      value: count(counts.gmailConnected),
      note: `of ${count(counts.real)} accounts`,
    },
    {
      label: 'New this week',
      value: count(counts.newThisWeek),
      note: `${count(counts.newToday)} today`,
    },
    { label: 'AI calls today', value: count(callsToday), note: 'All accounts, UTC day' },
  ];
  return (
    <dl className="grid grid-cols-4 gap-5 border-y border-border-subtle py-3.5 pl-2.5">
      {numbers.map((number) => (
        <div key={number.label} className="min-w-0 text-[13px]">
          <dd className="text-[22px] leading-7 font-semibold tracking-[-0.015em] tabular-nums">
            {number.value}
          </dd>
          <dt className="text-text-secondary">{number.label}</dt>
          <dd className="truncate text-text-tertiary">{number.note}</dd>
          {number.share !== undefined && (
            <dd
              aria-hidden="true"
              className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-selected"
            >
              <span
                className="block h-full rounded-full bg-text-primary"
                style={{ width: `${number.share * 100}%` }}
              />
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}