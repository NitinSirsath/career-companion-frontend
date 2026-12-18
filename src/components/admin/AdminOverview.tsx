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

/** How many of the newest accounts the Overview shows. */
const NEWEST_SHOWN = 5;

/** One of the newest accounts: a row that opens it at the side. */
function NewestRow({ account, onOpen }: { account: AdminAccount; onOpen: () => void }) {
  const state = accountState(account);
  const name = accountName(account);
  return (
    <li className="border-b border-border-subtle">
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_56px_16px] items-center gap-4 px-2.5 py-2.5 text-left text-sm transition-colors duration-70 ease-standard hover:bg-layer-hover"
      >
        <span className="truncate font-medium">{name}</span>
        <span className="truncate text-text-secondary">
          {name === account.email ? '' : account.email}
        </span>
        <span className={cn('truncate', STATE_TONE_CLASS[state.tone])}>{state.text}</span>
        <span className="text-right text-text-tertiary tabular-nums">
          {dayLabel(account.createdAt)}
        </span>
        <ChevronRightIcon size={15} aria-hidden="true" className="text-text-tertiary" />
      </button>
    </li>
  );
}

/** The Messages panel: when the last one went out, and the way to the Messages tab. */
function MessagesShortcut({ view }: { view: AdminView }) {
  const sent = useSentMessages();
  return (
    <section aria-label="Messages" className="panel p-4 text-sm">
      <h2 className="mb-2 text-xs font-semibold text-text-secondary">Messages</h2>
      <p className="text-text-secondary">{lastSentLabel(sent.data?.messages[0]?.sentAt)}</p>
      <Button
        size="sm"
        variant="secondary"
        className="mt-3"
        onClick={() => view.go({ tab: 'messages' })}
      >
        Write a message
      </Button>
    </section>
  );
}

/**
 * The Overview tab on laptops (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): what needs the owner
 * first, each row with its button; then how full the beta is, AI use and the newest accounts. The
 * free AI's state and money are one panel at the right.
 */
export function AdminOverviewTab({
  overview,
  items,
  view,
}: {
  overview: AdminOverview;
  items: LookItem[];
  view: AdminView;
}) {
  const newest = overview.accounts.slice(0, NEWEST_SHOWN);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-8">
      <div className="min-w-0">
        <SectionTitle title="Needs a look" note={items.length ? `· ${items.length}` : undefined} />
        <NeedsALook items={items} view={view} />
        <SectionTitle title="The beta" />
        <Numbers overview={overview} />
        <SectionTitle title="AI use" note="· AI calls per day, all accounts, last 14 days" />
        <CallsChart days={overview.aiCallsByDay} />
        <p className="mt-2 text-xs leading-[18px] text-text-tertiary">
          Today&rsquo;s bar is lighter: the day is not over. Days are UTC days, like the AI daily
          limits.
        </p>
        <SectionTitle
          title="Newest accounts"
          end={
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5"
              onClick={() => view.go({ tab: 'accounts' })}
            >
              All {count(overview.accounts.length)} accounts
            </Button>
          }
        />
        <ul className="border-t border-border-subtle">
          {newest.map((account) => (
            <NewestRow
              key={account.id}
              account={account}
              onOpen={() => view.go({ tab: view.tab, account: account.id })}
            />
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3 lg:sticky lg:top-20">
        <FreeAIPanel overview={overview} />
        <MessagesShortcut view={view} />
      </div>
    </div>
  );
}
