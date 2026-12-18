// @vitest-environment jsdom
/**
 * The Admin page's four tabs (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): Overview, Accounts,
 * Lists and Messages on laptops and phones; "Show accounts" from a Needs a look row; search and
 * filters over the accounts; one account at the side with its facts and buttons.
 */
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { User } from '../api/auth';
import type { AdminAccount, AdminOverview } from '../contracts/admin';
import {
  accountFactRows,
  accountNeedsLook,
  accountState,
  filterAccounts,
  filterCounts,
} from '../lib/adminAccounts';
import { accountNote } from '../lib/adminPhone';
import { adminSearchSchema, adminTabItems } from '../lib/adminTabs';
import { routeTree } from '../routeTree.gen';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: {
    get: vi.fn(),
    post: vi.fn(),
    getGmailStatus: vi.fn(),
    getAISettings: vi.fn(),
    listIntegrationTokens: vi.fn(),
  },
}));

const NOW = new Date();
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4111-8111-111111111111`;

const account = (overrides: Partial<AdminAccount> = {}): AdminAccount => ({
  id: id(1),
  email: 'priya@example.com',
  name: 'Priya Shah',
  testAccount: false,
  self: false,
  createdAt: minutesAgo(60 * 24 * 5),
  lastActiveAt: minutesAgo(5),
  gmail: { state: 'CONNECTED', lastSyncedAt: minutesAgo(5) },
  ai: { provider: 'career-companion', keyProblem: null },
  limitsReached: { ai: false, replies: false },
  aiDailyLimit: 250,
  aiFailedLast24h: 0,
  mailsChecked30d: 212,
  waitingMails: 0,
  oldestWaitingAt: null,
  applications: 9,
  suspension: null,
  ...overrides,
});

const ME = account({ id: id(0), email: 'owner@example.com', name: 'Owner', self: true });
const PRIYA = account();
const MARCO = account({
  id: id(2),
  email: 'marco@example.com',
  name: 'Marco Rossi',
  gmail: { state: 'SYNC_FAILING', lastSyncedAt: null },
  waitingMails: 12,
  oldestWaitingAt: minutesAgo(50),
});
const DAN = account({
  id: id(3),
  email: 'dan@example.com',
  name: null,
  suspension: {
    suspendedAt: minutesAgo(60 * 48),
    reason: 'It looked like a script.',
    request: { text: 'It is off now.', sentAt: minutesAgo(9) },
  },
});
const ANA = account({ id: id(4), email: 'ana@example.com', name: 'Ana Lima', testAccount: true });
const ALL = [ME, PRIYA, MARCO, DAN, ANA];

const overview = (accounts: AdminAccount[] = ALL): AdminOverview => ({
  generatedAt: NOW.toISOString(),
  betaUserLimit: 99,
  accounts,
  freeAI: { onServer: true, switchedOff: false },
  freeAIPauses: [],
  aiCallsByDay: Array.from({ length: 14 }, (_, i) => ({
    day: new Date(NOW.getTime() - (13 - i) * 86_400_000).toISOString().slice(0, 10),
    calls: 10 * i,
  })),
});

const INVITE = {
  email: 'noor@example.com',
  source: 'FRIEND',
  otherSource: null,
  createdAt: minutesAgo(60 * 30),
};

const MEMBER = { email: 'core@example.com', name: 'Core Member', joinedAt: minutesAgo(60 * 5) };

function answer(url: string) {
  if (url === '/api/admin') return overview();
  if (url === '/api/admin/free-ai-money')
    return { state: 'OK', todayUsd: 0.03, monthUsd: 1.63, limitUsd: 3, leftUsd: 1.37 };
  if (url === '/api/admin/messages') return { messages: [], alertDevices: {} };
  if (url === '/api/admin/invites') return { invites: [INVITE] };
  if (url === '/api/admin/core-list') return { members: [MEMBER] };
  return Promise.reject(new ApiError('Not found', 'http', 404, 'NOT_FOUND'));
}

const setWidth = (width: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
let desktopWidth: number;

function show(path = '/admin') {
  const user: User = { id: ME.id, email: ME.email, name: 'Owner', admin: true };
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { user },
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const tab = (name: RegExp | string) => screen.getByRole('tab', { name });

beforeEach(() => {
  desktopWidth = window.innerWidth;
  vi.mocked(api.get).mockImplementation(async (url: string) => answer(url));
  vi.mocked(api.getAISettings).mockRejectedValue(new ApiError('n/a', 'http', 404));
});
afterEach(() => {
  cleanup();
  setWidth(desktopWidth);
  vi.clearAllMocks();
});

describe('the words', () => {
  it('says how an account is doing, the worst thing first', () => {
    expect(accountState(PRIYA)).toEqual({ text: 'All good', tone: 'plain' });
    expect(accountState(MARCO)).toEqual({ text: 'Gmail sync failing', tone: 'red' });
    expect(accountState(DAN)).toEqual({ text: 'Suspended', tone: 'red' });
    expect(accountState(account({ waitingMails: 1, oldestWaitingAt: minutesAgo(1) }))).toEqual({
      text: '1 mail waiting for the AI',
      tone: 'yellow',
    });
    expect(
      accountState(account({ gmail: { state: 'NOT_CONNECTED', lastSyncedAt: null } })).tone,
    ).toBe('grey');
    // Phones: the same words under the name, the email while all is good.
    expect(accountNote(MARCO)).toEqual({ text: 'Gmail sync failing', red: true });
    expect(accountNote(PRIYA)).toEqual({ text: 'priya@example.com', red: false });
  });

  it('filters by what needs a look, suspended and test, and searches name and email', () => {
    expect(filterCounts(ALL)).toEqual({ all: 5, look: 2, suspended: 1, test: 1 });
    expect(filterAccounts(ALL, 'look').map((each) => each.email)).toEqual([
      'marco@example.com',
      'dan@example.com',
    ]);
    // A suspended account that asked nothing waits for the owner, so it does not need a look.
    const quiet = { ...DAN, suspension: { ...DAN.suspension!, request: null } };
    expect(accountNeedsLook(quiet)).toBe(false);
    expect(accountNeedsLook(account({ aiFailedLast24h: 2 }))).toBe(true);
    expect(filterAccounts(ALL, 'all', ' ROSSI ').map((each) => each.email)).toEqual([
      'marco@example.com',
    ]);
    expect(filterAccounts(ALL, 'test', 'priya')).toEqual([]);
  });

  it("lists an account's facts, with its waiting mails last", () => {
    const facts = accountFactRows(MARCO);
    expect(facts.map((fact) => fact.label)).toEqual([
      'State',
      'Signed up',
      'Last active',
      'Gmail',
      'AI',
      'AI calls a day, at most',
      'Mails checked, 30 days',
      'Applications',
      'Waiting for the AI',
    ]);
    expect(facts[3]).toMatchObject({ value: 'Sync failing', tone: 'red' });
    expect(facts[8].value).toMatch(/^12 mails, since /);
  });

  it('numbers the tabs on laptops, only Overview on phones, and drops an unknown tab', () => {
    const counts = { look: 2, accounts: 1234, lists: 3 };
    expect(adminTabItems(counts, false).map((item) => item.count)).toEqual([
      2,
      '1,234',
      '3',
      undefined,
    ]);
    expect(adminTabItems(counts, true).map((item) => item.count)).toEqual([
      2,
      undefined,
      undefined,
      undefined,
    ]);
    expect(adminTabItems({ look: 0, accounts: 1 }, false)[0].count).toBeUndefined();
    expect(adminSearchSchema.parse({ tab: 'money', filter: 'look' })).toEqual({ filter: 'look' });
  });
});

describe('on laptops', () => {
  it('opens on Overview, with the accounts, the lists and messages on their own tabs', async () => {
    show();
    expect(await screen.findByRole('heading', { name: /^Needs a look/ })).toBeInTheDocument();
    expect(tab(/^Overview/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/^Overview/)).toHaveTextContent('3');
    expect(tab(/^Accounts/)).toHaveTextContent('5');
    expect(
      await within(screen.getByRole('region', { name: 'Free AI' })).findByText('$1.37'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Accounts' })).not.toBeInTheDocument();

    fireEvent.click(tab(/^Lists/));
    expect(await screen.findByText('noor@example.com')).toBeInTheDocument();
    // The core list is first on the tab; the tab counts the people on both lists.
    const lists = screen.getAllByRole('heading', { level: 2 }).map((each) => each.textContent);
    expect(lists).toEqual(['Core list· 1', 'Release invites· 1']);
    expect(screen.getByText('core@example.com')).toBeInTheDocument();
    await waitFor(() => expect(tab(/^Lists/)).toHaveTextContent('2'));
    fireEvent.click(tab('Messages'));
    expect(await screen.findByLabelText('Message')).toBeInTheDocument();
    expect(screen.getByText('Your message shows here.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Back at 9.' } });
    expect(screen.getAllByText('Back at 9.')).toHaveLength(2);
  });

  it('shows the accounts a Needs a look row is about, and searches them', async () => {
    show();
    const rows = await screen.findAllByRole('button', { name: 'Show accounts' });
    fireEvent.click(rows[0]);
    const table = await screen.findByRole('table', { name: 'Accounts' });
    expect(screen.getByRole('button', { name: /^Needs a look/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(table).getByRole('button', { name: 'Marco Rossi' })).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'Priya Shah' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    expect(await screen.findByRole('button', { name: 'Priya Shah' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search accounts'), { target: { value: 'ana' } });
    expect(
      within(screen.getByRole('table', { name: 'Accounts' })).getAllByRole('button'),
    ).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Search accounts'), { target: { value: 'zzz' } });
    expect(screen.getByText('No account fits. Clear the search or pick All.')).toBeInTheDocument();
  });

  it('opens an account at the side with its facts, and writes to it from there', async () => {
    const router = show('/admin?tab=accounts');
    fireEvent.click(await screen.findByRole('button', { name: 'dan@example.com' }));
    const panel = await screen.findByRole('dialog', { name: 'dan@example.com' });
    expect(within(panel).getByText('It looked like a script.')).toBeInTheDocument();
    expect(within(panel).getByText(/“It is off now\.”/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Suspend…' })).not.toBeInTheDocument();

    // Another row opens another account; the first one's panel goes.
    fireEvent.click(screen.getByRole('button', { name: 'Marco Rossi' }));
    const marco = await screen.findByRole('dialog', { name: 'Marco Rossi' });
    // "Gmail sync failing" is its state; its Gmail fact says the same in two words.
    expect(within(marco).getByText('Sync failing')).toBeInTheDocument();
    fireEvent.click(within(marco).getByRole('button', { name: 'Message' }));
    expect(await screen.findByRole('combobox', { name: 'To' })).toHaveTextContent(
      'marco@example.com',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toEqual({ tab: 'messages', to: MARCO.id });
  });

  it("opens an account's own address at the side of the Accounts tab", async () => {
    const router = show(`/admin/accounts/${MARCO.id}`);
    expect(await screen.findByRole('dialog', { name: 'Marco Rossi' })).toBeInTheDocument();
    expect(tab(/^Accounts/)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Close account' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toEqual({ tab: 'accounts' });
  });
});

describe('on phones', () => {
  beforeEach(() => {
    setWidth(390);
    vi.mocked(api.getGmailStatus).mockResolvedValue({
      connected: true,
      gmailEmail: 'me@example.com',
      status: 'CONNECTED',
      syncStatus: 'IDLE',
      lastSyncedAt: null,
      canSend: true,
    });
    vi.mocked(api.listIntegrationTokens).mockResolvedValue({
      items: [],
      metadata: { limit: 20, offset: 0, nextOffset: null },
    });
  });

  it('has the same four tabs, and "Show" opens the accounts that need a look', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'Needs a look · 3' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((each) => each.textContent)).toEqual([
      'Overview3',
      'Accounts',
      'Lists',
      'Messages',
    ]);
    expect(screen.queryByRole('button', { name: 'Message to everyone' })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show' })[0]);
    const marco = await screen.findByRole('link', { name: /^Marco Rossi/ });
    expect(marco).toHaveAttribute('href', `/admin/accounts/${MARCO.id}`);
    expect(screen.queryByRole('link', { name: /^Priya Shah/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Accounts · 2' })).toBeInTheDocument();
  });

  it('lists the invites with Copy emails on top, and the message bar only on Messages', async () => {
    show('/admin?tab=lists');
    expect(await screen.findByText('noor@example.com')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((each) => each.textContent)).toEqual([
      'Core list · 1',
      'Release invites · 1',
    ]);
    expect(screen.getAllByRole('button', { name: 'Copy emails' })).toHaveLength(2);
    fireEvent.click(tab('Messages'));
    expect(await screen.findByRole('button', { name: 'Message to everyone' })).toBeInTheDocument();
    expect(await screen.findByText('None yet.')).toBeInTheDocument();
  });

  it('says so when the invites do not load, and tries again on a tap', async () => {
    let fail = true;
    vi.mocked(api.get).mockImplementation(async (url: string) =>
      url === '/api/admin/invites' && fail
        ? Promise.reject(new ApiError('Down', 'http', 500))
        : answer(url),
    );
    show('/admin?tab=lists');
    const row = await screen.findByRole('button', { name: /^Could not load the invites/ });
    fail = false;
    fireEvent.click(row);
    expect(await screen.findByText('noor@example.com')).toBeInTheDocument();
  });

  it("writes to one account from that account's page", async () => {
    show(`/admin/accounts/${MARCO.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^Message this account/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Message' });
    expect(within(sheet).getByRole('combobox', { name: 'To' })).toHaveValue(MARCO.id);
  });
});
