import type { ReactNode } from 'react';
import { useFreeAIMoney, useResumeAccount } from '../../api/admin';
import type { AdminAccount, AdminOverview } from '../../contracts/admin';
import { needsALook, whenLabel, type LookItem } from '../../lib/admin';
import { phoneNumbers } from '../../lib/adminPhone';
import { adminTabItems } from '../../lib/adminTabs';
import { cn } from '../../lib/utils';
import { PlainRow, PlainSection } from '../phone/PlainList';
import { TabPanel, Tabs } from '../ui/tabs';
import { PhoneCoreList } from './AdminCoreList';
import { PhoneInvites } from './AdminInvites';
import { CallsChart } from './CallsChart';
import { PhoneFreeAI, PhoneTryAction } from './FreeAIControls';
import { PhoneMoneyRows } from './FreeAIMoney';
import { PhoneAccounts } from './PhoneAccounts';
import { PhoneMessages } from './PhoneMessages';
import { useAdminView } from './useAdminView';

/** Four numbers in one line (mock screen 13). */
function Numbers({ overview }: { overview: AdminOverview }) {
  return (
    <dl className="grid grid-cols-4 px-1 pt-1 pb-3.5">
      {phoneNumbers(overview).map((number) => (
        <div key={number.label} className="flex flex-col-reverse">
          <dt className="text-[11.5px] leading-4 font-medium text-text-secondary">
            {number.label}
          </dt>
          <dd className="text-[22px] leading-7 font-bold tabular-nums">{number.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Resume at once, as blue words at the right of the row. */
function ResumeAction({ account }: { account: AdminAccount }) {
  const resume = useResumeAccount();
  let label = 'Resume';
  if (resume.isPending) label = 'Resuming…';
  else if (resume.error) label = 'Try again';
  return (
    <button
      type="button"
      onClick={() => resume.mutate({ id: account.id })}
      disabled={resume.isPending}
      className="cursor-pointer text-[14.5px] font-semibold text-link disabled:opacity-50"
    >
      {label}
    </button>
  );
}

/** "daniel.o@example.com · Today, 2:05 PM": who asked, and when (mock screen 13). */
function resumeLine(account: AdminAccount) {
  const sent = account.suspension?.request?.sentAt;
  return sent ? `${account.email} · ${whenLabel(sent)}` : account.email;
}

/** The blue words at the right of a Needs a look row: Resume, Try now, or Show the accounts. */
function lookAction(item: LookItem, onShow: () => void): ReactNode {
  if (item.resume) return <ResumeAction account={item.resume.account} />;
  if (item.retryFreeAI) return <PhoneTryAction />;
  if (!item.showAccounts) return undefined;
  return (
    <button
      type="button"
      onClick={onShow}
      className="cursor-pointer text-[14.5px] font-semibold text-link"
    >
      Show
    </button>
  );
}

function LookRow({ item, onShow }: { item: LookItem; onShow: () => void }) {
  return (
    <PlainRow
      detail={
        <>
          <span className={cn(item.tone === 'red' && 'text-late')}>
            {item.resume ? resumeLine(item.resume.account) : item.detail}
          </span>
          {item.resume && (
            <span className="mt-1 block text-text-primary">&ldquo;{item.resume.text}&rdquo;</span>
          )}
        </>
      }
      end={lookAction(item, onShow)}
    >
      {item.title}
    </PlainRow>
  );
}

function NeedsALook({ items, onShow }: { items: LookItem[]; onShow: () => void }) {
  return (
    <PlainSection label={items.length ? `Needs a look · ${items.length}` : 'Needs a look'}>
      {items.length ? (
        items.map((item) => <LookRow key={item.key} item={item} onShow={onShow} />)
      ) : (
        <PlainRow>
          All good. No paused AI, waiting mails, failing syncs, unread mails, key problems or limits
          reached.
        </PlainRow>
      )}
    </PlainSection>
  );
}

/**
 * The Overview tab on phones: four numbers in one line, what needs a look, then the free AI with
 * its money and AI calls per day, which had a page of their own before the tabs.
 */
function Overview({
  overview,
  items,
  onShow,
}: {
  overview: AdminOverview;
  items: LookItem[];
  onShow: () => void;
}) {
  return (
    <>
      <Numbers overview={overview} />
      <NeedsALook items={items} onShow={onShow} />
      <PhoneFreeAI overview={overview} />
      <PlainSection label="Free AI on OpenRouter">
        <PhoneMoneyRows />
      </PlainSection>
      <PlainSection
        label="AI calls per day"
        note="All accounts, last 14 days. Today's bar is lighter: the day is not over. Days are UTC days, like the AI daily limits."
      >
        {/* Inside the page's side margins: the list is edge to edge, the chart's numbers are not. */}
        <div className="px-[18px] pt-2">
          <CallsChart days={overview.aiCallsByDay} />
        </div>
      </PlainSection>
    </>
  );
}

/**
 * The Admin page on phones (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): the same four tabs as
 * on laptops, as a switch under the title. Overview opens first and carries the number of things
 * that need a look; an account opens its own page from Accounts.
 */
export function PhoneAdmin({ overview }: { overview: AdminOverview }) {
  const view = useAdminView();
  const money = useFreeAIMoney();
  const items = needsALook(overview, money.data);
  const tabs = adminTabItems({ look: items.length, accounts: overview.accounts.length }, true);
  return (
    <Tabs
      label="Admin sections"
      look="underline"
      items={tabs}
      value={view.tab}
      onValueChange={(tab) => view.go({ tab })}
    >
      <TabPanel value="overview" className="pt-4">
        <Overview
          overview={overview}
          items={items}
          onShow={() => view.go({ tab: 'accounts', filter: 'look' })}
        />
      </TabPanel>
      <TabPanel value="accounts" className="pt-4">
        <PhoneAccounts
          accounts={overview.accounts}
          filter={view.filter}
          onFilter={(filter) => view.go({ tab: 'accounts', filter })}
        />
      </TabPanel>
      <TabPanel value="lists" className="pt-5">
        <PhoneCoreList />
        <PhoneInvites />
      </TabPanel>
      <TabPanel value="messages" className="pt-5">
        <PhoneMessages accounts={overview.accounts} />
      </TabPanel>
    </Tabs>
  );
}
