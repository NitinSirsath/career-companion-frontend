import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronRightIcon } from 'lucide-react';
import { problem, useResumeAccount, useSuspendAccount } from '../../api/admin';
import { SUSPEND_REASON_MAX_LENGTH, type AdminAccount } from '../../contracts/admin';
import { clock } from '../../lib/aiLabels';
import { ACCOUNTS_PER_PAGE, aiLabel, count, KEY_PROBLEM, whenLabel } from '../../lib/admin';
import { filterAccounts, type AccountFilter } from '../../lib/adminAccounts';
import { accountName } from '../../lib/adminPhone';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { DataTable } from '../ui/data-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { InlineNotification } from '../ui/notification';
import { Pagination } from '../ui/pagination';
import { Textarea } from '../ui/textarea';
import { ToolbarSearch } from '../ui/toolbar';
import { AccountFilters } from './AccountFilters';

/** The reason is required: the user sees it on their suspended page (owner, 18 Nov 2026). */
export function SuspendDialog({
  account,
  onClose,
}: {
  account: AdminAccount;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const suspend = useSuspendAccount();
  const ready = reason.trim().length > 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suspend {account.email}?</DialogTitle>
          <DialogDescription>
            They can still sign in, but see only a &ldquo;suspended&rdquo; page with a form to ask
            you to resume.
          </DialogDescription>
        </DialogHeader>
        <ul className="-mt-3 mb-5 list-disc space-y-1 pl-5 text-sm text-text-secondary">
          <li>Gmail sync, NorthList Apply and alerts stop for them.</li>
          <li>Their data and their beta place are kept. Resume brings everything back.</li>
        </ul>
        <label className="text-[13px] font-medium" htmlFor="suspend-reason">
          Why are they suspended? (required, they will see it)
        </label>
        <Textarea
          id="suspend-reason"
          className="mt-1.5 rounded-xl"
          rows={3}
          maxLength={SUSPEND_REASON_MAX_LENGTH}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {suspend.error && (
          <InlineNotification kind="error" className="mt-3">
            {problem(suspend.error)}
          </InlineNotification>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={!ready}
            loading={suspend.isPending}
            onClick={() =>
              suspend.mutate({ id: account.id, reason: reason.trim() }, { onSuccess: onClose })
            }
          >
            {suspend.isPending ? 'Suspending…' : 'Suspend'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function resumeLabel(pending: boolean, failed: boolean) {
  if (pending) return 'Resuming…';
  return failed ? 'Try again' : 'Resume';
}

/** Resume at once: it only gives back what the account had. */
export function ResumeButton({ account }: { account: AdminAccount }) {
  const resume = useResumeAccount();
  return (
    <Button
      size="sm"
      variant="secondary"}
      loading={resume.isPending}
      title={resume.error ? problem(resume.error) : undefined}
      onClick={() => resume.mutate({ id: account.id })}
    >
      {resumeLabel(resume.isPending, !!resume.error)}
    </Button>
  );
}

/**
 * The name over the email, then what marks the account as plain words: You, Test, and Suspended in
 * red. The name is the row's button: a click anywhere on the row opens the account at the side.
 */
function AccountCell({
  account,
  open,
  onOpen,
}: {
  account: AdminAccount;
  open: boolean;
  onOpen: (id: string) => void;
}) {
  const name = accountName(account);
  const flags = [account.self && 'You', account.testAccount && 'Test'].filter(Boolean);
  return (
    <div className="flex min-w-0 flex-col items-start">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpen(account.id)}
        className={cn(
          'max-w-full cursor-pointer truncate text-left font-medium outline-none after:absolute after:inset-0 after:content-[""] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-border-focus',
          open && 'after:shadow-[inset_2px_0_0_var(--text-primary)]',
        )}
      >
        {name}
      </button>
      {name !== account.email && (
        <span className="max-w-full truncate text-xs text-text-secondary">{account.email}</span>
      )}
      {flags.length > 0 && <span className="text-xs text-text-tertiary">{flags.join(' · ')}</span>}
      {account.suspension && (
        <span className="text-xs text-danger-text">
          Suspended{account.suspension.request ? ' · asks to resume' : ''}}
        </span>
      )}
    </div>
  );
}

/** Gmail in words: grey while fine, red when sync fails or access was removed. */
function GmailCell({ account }: { account: AdminAccount }) {
  const { state, lastSyncedAt } = account.gmail;
  if (state === 'SYNC_FAILING') return <span className="text-danger-text">Sync failing</span>;
  if (state === 'ACCESS_REMOVED') return <span className="text-danger-text">Access removed</span>;
  if (state === 'NOT_CONNECTED') return <span className="text-text-tertiary">Not connected</span>;
  return (
    <span className="text-text-secondary">
      {lastSyncedAt ? `Synced ${clock(lastSyncedAt)}` : 'Connected'}
    </span>
  );
}

/** The AI in words; a key problem in red; a reached daily limit and waiting mails in yellow. */
function AICell({ account }: { account: AdminAccount }) {
  const label = aiLabel(account);
  if (!label) return <span className="text-text-tertiary">Not set up</span>;
  return (
    <div className="flex min-w-0 flex-col items-start text-text-secondary">
      <span className="max-w-full truncate">{label}</span>
      {account.ai.keyProblem && (
        <span className="text-xs text-danger-text">{KEY_PROBLEM[account.ai.keyProblem]}</span>
      )}
      {account.limitsReached.ai && <span className="text-xs text-tag-yellow">Daily limit</span>}
      {account.waitingMails > 0 && (
        <span className="text-xs text-tag-yellow">{count(account.waitingMails)} waiting</span>
      )}
    </div>
  );
}

const lastActive = (account: AdminAccount) =>
  account.lastActiveAt ? whenLabel(account.lastActiveAt) : '—';

function columns(
  openId: string | undefined,
  onOpen: (id: string) => void,
): ColumnDef<AdminAccount>[] {
  return [
    {
      id: 'account',
      header: 'Account',
      cell: ({ row }) => (
        <AccountCell account={row.original} open={row.original.id === openId} onOpen={onOpen} />
      ),
    },
    {
      id: 'active',
      header: 'Last active',
      meta: { className: 'text-text-secondary' },
      cell: ({ row }) => lastActive(row.original),
    },
    { id: 'gmail', header: 'Gmail', cell: ({ row }) => <GmailCell account={row.original} /> },
    { id: 'ai', header: 'AI', cell: ({ row }) => <AICell account={row.original} /> },
    {
      id: 'mails',
      header: () => <span title="Mails checked in the last 30 days">Mails</span>,
      meta: { className: 'md:text-right tabular-nums text-text-secondary' },
      cell: ({ row }) => count(row.original.mailsChecked30d),
    },
    {
      id: 'applications',
      header: () => <span title="Applications">Apps</span>,
      meta: { className: 'md:text-right tabular-nums text-text-secondary' },
      cell: ({ row }) => count(row.original.applications),
    },
    {
      id: 'open',
      header: '',
      cell: () => (
        <ChevronRightIcon size={15} aria-hidden="true" className="mt-0.5 text-text-tertiary" />
      ),
    },
  ];
}

/**
 * The Accounts tab on laptops (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): search by name or
 * email, the filters, then every account that fits, newest first, 25 at a time. A row opens the
 * account at the side, where its facts and its buttons are.
 */
export function AdminAccounts({
  accounts,
  filter,
  onFilter,
  openId,
  onOpen,
}: {
  accounts: readonly AdminAccount[];
  filter: AccountFilter;
  onFilter: (filter: AccountFilter) => void;
  openId: string | undefined;
  onOpen: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const list = filterAccounts(accounts, filter, search);
  const page = list.slice(offset, offset + ACCOUNTS_PER_PAGE);
  const last = Math.min(offset + ACCOUNTS_PER_PAGE, list.length);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="w-72">
          <ToolbarSearch
            label="Search accounts"
            placeholder="Search name or email"
            value={search}
            onChange={(words) => {
              setSearch(words);
              setOffset(0);
            }}
          />
        </div>
        <AccountFilters
          accounts={accounts}
          value={filter}
          onChange={(next) => {
            onFilter(next);
            setOffset(0);
          }}
        />
      </div>
      <DataTable
        label="Accounts"
        data={page}
        columns={columns(openId, onOpen)}
        getRowId={(account) => account.id}
        gridTemplate="minmax(0,1.8fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.1fr) 56px 44px 16px"
        empty={
          <p className="py-5 text-sm text-text-secondary">
            No account fits. Clear the search or pick All.
          </p>
        }
        footer={
          list.length > ACCOUNTS_PER_PAGE && (
            <Pagination
              offset={offset}
              limit={ACCOUNTS_PER_PAGE}
              hasNext={last < list.length}
              onPrevious={() => setOffset(Math.max(0, offset - ACCOUNTS_PER_PAGE))}
              onNext={() => setOffset(offset + ACCOUNTS_PER_PAGE)}
              summary={`${offset + 1}–${last} of ${count(list.length)}`}
            />
          )
        }
      />
    </>
  );
}
