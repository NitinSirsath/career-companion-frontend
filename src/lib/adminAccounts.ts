import type { AdminAccount } from '../contracts/admin';
import { clock } from './aiLabels';
import { aiLabel, count, dayLabel, KEY_PROBLEM, mailsWord, whenLabel } from './admin';

// One account on the Admin page (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): how it is doing in
// one line, the filters over the accounts list, and the facts its side panel shows.

export type StateTone = 'red' | 'yellow' | 'grey' | 'plain';

export interface AccountState {
  text: string;
  tone: StateTone;
}

/** How the account is doing, the worst thing first; "All good" when nothing is wrong. */
export function accountState(account: AdminAccount): AccountState {
  if (account.suspension) return { text: 'Suspended', tone: 'red' };
  if (account.gmail.state === 'SYNC_FAILING') return { text: 'Gmail sync failing', tone: 'red' };
  if (account.gmail.state === 'ACCESS_REMOVED')
    return { text: 'Gmail access removed', tone: 'red' };
  if (account.ai.keyProblem) return { text: KEY_PROBLEM[account.ai.keyProblem], tone: 'red' };
  if (account.limitsReached.ai) return { text: 'Daily limit reached', tone: 'yellow' };
  if (account.limitsReached.replies) return { text: 'Reply limit reached', tone: 'yellow' };
  if (account.waitingMails > 0)
    return { text: `${mailsWord(account.waitingMails)} waiting for the AI`, tone: 'yellow' };
  if (account.gmail.state === 'NOT_CONNECTED') return { text: 'Gmail not connected', tone: 'grey' };
  return { text: 'All good', tone: 'plain' };
}

export const STATE_TONE_CLASS: Record<StateTone, string> = {
  red: 'text-danger-text',
  yellow: 'text-tag-yellow',
  grey: 'text-text-tertiary',
  plain: 'text-text-secondary',
};

export const ACCOUNT_FILTERS = ['all', 'look', 'suspended', 'test'] as const;
export type AccountFilter = (typeof ACCOUNT_FILTERS)[number];

export const ACCOUNT_FILTER_LABEL: Record<AccountFilter, string> = {
  all: 'All',
  look: 'Needs a look',
  suspended: 'Suspended',
  test: 'Test',
};

/**
 * True when the account is in one of the Needs a look rows: it asks to resume, or something is
 * wrong with its Gmail, its AI key, its limits or its waiting mails. A suspended account that asked
 * nothing waits for the owner's own move, so it does not count.
 */
export function accountNeedsLook(account: AdminAccount): boolean {
  if (account.suspension) return account.suspension.request !== null;
  const tone = accountState(account).tone;
  return tone === 'red' || tone === 'yellow' || account.aiFailedLast24h > 0;
}

const FILTER_TEST: Record<AccountFilter, (account: AdminAccount) => boolean> = {
  all: () => true,
  look: accountNeedsLook,
  suspended: (account) => account.suspension !== null,
  test: (account) => account.testAccount,
};

/** The accounts of one filter whose name or email holds the searched words. */
export function filterAccounts(
  accounts: readonly AdminAccount[],
  filter: AccountFilter,
  search = '',
): AdminAccount[] {
  const words = search.trim().toLowerCase();
  return accounts.filter(
    (account) =>
      FILTER_TEST[filter](account) &&
      (!words || `${account.name ?? ''} ${account.email}`.toLowerCase().includes(words)),
  );
}

/** How many accounts each filter holds, for the number on its button. */
export function filterCounts(accounts: readonly AdminAccount[]): Record<AccountFilter, number> {
  return {
    all: accounts.length,
    look: accounts.filter(FILTER_TEST.look).length,
    suspended: accounts.filter(FILTER_TEST.suspended).length,
    test: accounts.filter(FILTER_TEST.test).length,
  };
}

export interface AccountFact {
  label: string;
  value: string;
  tone: StateTone;
}

function gmailFact(account: AdminAccount): AccountFact {
  const { state, lastSyncedAt } = account.gmail;
  const label = 'Gmail';
  if (state === 'SYNC_FAILING') return { label, value: 'Sync failing', tone: 'red' };
  if (state === 'ACCESS_REMOVED') return { label, value: 'Access removed in Google', tone: 'red' };
  if (state === 'NOT_CONNECTED') return { label, value: 'Not connected', tone: 'grey' };
  return {
    label,
    value: lastSyncedAt ? `Synced ${clock(lastSyncedAt)}` : 'Connected',
    tone: 'plain',
  };
}

function aiFact(account: AdminAccount): AccountFact {
  const name = aiLabel(account);
  const label = 'AI';
  if (!name) return { label, value: 'Not set up', tone: 'grey' };
  if (account.ai.keyProblem)
    return { label, value: `${name} · ${KEY_PROBLEM[account.ai.keyProblem]}`, tone: 'red' };
  return { label, value: name, tone: 'plain' };
}

/** The side panel's facts, top to bottom. Counts only, never a mail. */
export function accountFactRows(account: AdminAccount): AccountFact[] {
  const state = accountState(account);
  const facts: AccountFact[] = [
    { label: 'State', value: state.text, tone: state.tone },
    { label: 'Signed up', value: dayLabel(account.createdAt), tone: 'plain' },
    {
      label: 'Last active',
      value: account.lastActiveAt ? whenLabel(account.lastActiveAt) : '—',
      tone: 'plain',
    },
    gmailFact(account),
    aiFact(account),
    {
      label: 'AI calls a day, at most',
      value: account.aiDailyLimit > 0 ? count(account.aiDailyLimit) : 'Paused',
      tone: account.limitsReached.ai ? 'yellow' : 'plain',
    },
    { label: 'Mails checked, 30 days', value: count(account.mailsChecked30d), tone: 'plain' },
    { label: 'Applications', value: count(account.applications), tone: 'plain' },
  ];
  if (account.waitingMails > 0)
    facts.push({
      label: 'Waiting for the AI',
      value: account.oldestWaitingAt
        ? `${mailsWord(account.waitingMails)}, since ${clock(account.oldestWaitingAt)}`
        : mailsWord(account.waitingMails),
      tone: 'yellow',
    });
  if (account.aiFailedLast24h > 0)
    facts.push({
      label: 'AI could not read',
      value: `${mailsWord(account.aiFailedLast24h)}, last 24 hours`,
      tone: 'yellow',
    });
  return facts;
}
