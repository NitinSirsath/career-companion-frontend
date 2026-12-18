// @vitest-environment jsdom
/**
 * The owner's AI controls on the Admin page (owner, 13 Dec 2026): Try free AI now, the free AI
 * switch, the mails that wait for the AI, and Read waiting mails for one account, on laptops and
 * phones.
 */
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { User } from '../api/auth';
import type { AdminAccount, AdminOverview } from '../contracts/admin';
import { needsALook } from '../lib/admin';
import { freeAIStatus, readWaitingResult, retryResult, waitingSummary } from '../lib/adminAI';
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
const PRIYA_ID = '11111111-1111-4111-8111-111111111111';

const account = (overrides: Partial<AdminAccount> = {}): AdminAccount => ({
  id: PRIYA_ID,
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

const ME = account({
  id: '00000000-0000-4000-8000-000000000000',
  email: 'owner@example.com',
  name: 'Owner',
  self: true,
});

const PAUSE = {
  model: 'openai/gpt-6-luna',
  reason: 'ACCOUNT_OR_BILLING' as const,
  resumesAt: new Date(NOW.getTime() + 10 * 60_000).toISOString(),
};

const overview = (overrides: Partial<AdminOverview> = {}): AdminOverview => ({
  generatedAt: NOW.toISOString(),
  betaUserLimit: 99,
  accounts: [ME, account()],
  freeAI: { onServer: true, switchedOff: false },
  freeAIPauses: [],
  aiCallsByDay: Array.from({ length: 14 }, (_, i) => ({
    day: new Date(NOW.getTime() - (13 - i) * 86_400_000).toISOString().slice(0, 10),
    calls: 10 * i,
  })),
  ...overrides,
});

let current: AdminOverview;

function answer(url: string) {
  if (url === '/api/admin') return current;
  if (url === '/api/admin/free-ai-money')
    return { state: 'OK', todayUsd: 0.03, monthUsd: 1.63, limitUsd: 3, leftUsd: 1.37 };
  if (url === '/api/admin/messages') return { messages: [], alertDevices: {} };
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
}

beforeEach(() => {
  desktopWidth = window.innerWidth;
  current = overview();
  vi.mocked(api.get).mockImplementation(async (url: string) => answer(url));
  vi.mocked(api.getAISettings).mockRejectedValue(new ApiError('n/a', 'http', 404));
});
afterEach(() => {
  cleanup();
  setWidth(desktopWidth);
  vi.clearAllMocks();
});

describe('the words', () => {
  it('names the free AI state: off on the server, switched off, paused or on', () => {
    expect(
      freeAIStatus(overview({ freeAI: { onServer: false, switchedOff: true } })),
    ).toMatchObject({ label: 'Off on the server', canRetry: false, switchTo: null });
    expect(freeAIStatus(overview({ freeAI: { onServer: true, switchedOff: true } }))).toMatchObject(
      { label: 'Switched off', canRetry: false, switchTo: 'on' },
    );
    const paused = freeAIStatus(overview({ freeAIPauses: [PAUSE] }));
    expect(paused).toMatchObject({ label: 'Paused for everyone', canRetry: true, switchTo: 'off' });
    expect(paused.detail).toContain('tries again by itself');
    expect(freeAIStatus(overview())).toMatchObject({ label: 'On', canRetry: false });
  });

  it('counts the waiting mails, and says what the buttons did', () => {
    expect(waitingSummary([account()])).toBe('No mails wait for the AI.');
    expect(
      waitingSummary([account({ waitingMails: 1 }), account({ id: 'x', waitingMails: 37 })]),
    ).toBe('38 mails wait for the AI in 2 accounts.');
    expect(waitingSummary([account({ waitingMails: 1 })])).toBe(
      '1 mail waits for the AI in 1 account.',
    );
    expect(retryResult(0)).toBe('Tried again. No mails were waiting.');
    expect(retryResult(2)).toBe('Tried again. The waiting mails of 2 accounts are being read.');
    expect(readWaitingResult(1)).toBe('Sent 1 mail to the AI.');
    expect(readWaitingResult(0)).toMatch(/^None could go now/);
  });

  it('lists mails waiting over half an hour under Needs a look, and a pause with Try now', () => {
    const fresh = account({ waitingMails: 3, oldestWaitingAt: minutesAgo(5) });
    expect(needsALook(overview({ accounts: [fresh] }), undefined, NOW)).toEqual([]);
    const stuck = account({ waitingMails: 38, oldestWaitingAt: minutesAgo(90) });
    const items = needsALook(
      overview({ accounts: [stuck], freeAIPauses: [PAUSE] }),
      undefined,
      NOW,
    );
    expect(items.map((item) => [item.title, !!item.retryFreeAI])).toEqual([
      ['Free AI paused for everyone', true],
      ['38 mails waiting for the AI · 1 account', false],
    ]);
    expect(items[1].detail).toMatch(/^priya@example\.com \(38, since /);
  });

  it('shows "switched off" instead of a pause while the owner has the free AI off', () => {
    const items = needsALook(
      overview({ freeAI: { onServer: true, switchedOff: true }, freeAIPauses: [PAUSE] }),
      undefined,
      NOW,
    );
    expect(items.map((item) => item.title)).toEqual(['Free AI switched off']);
    expect(
      needsALook(
        overview({ freeAI: { onServer: false, switchedOff: false }, freeAIPauses: [PAUSE] }),
        undefined,
        NOW,
      ),
    ).toEqual([]);
  });
});

describe('on laptops', () => {
  it('tries the free AI again from the panel, and says what it did', async () => {
    current = overview({
      freeAIPauses: [PAUSE],
      accounts: [ME, account({ waitingMails: 38, oldestWaitingAt: minutesAgo(90) })],
    });
    vi.mocked(api.post).mockResolvedValue({ accounts: 1 });
    show();
    const panel = await screen.findByRole('region', { name: 'Free AI' });
    expect(within(panel).getByText('Paused for everyone')).toBeInTheDocument();
    expect(within(panel).getByText('38 mails wait for the AI in 1 account.')).toBeInTheDocument();
    // The pause row under Needs a look has its own Try now.
    expect(screen.getByRole('button', { name: 'Try now' })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Try free AI now' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/free-ai/retry'));
    expect(
      await within(panel).findByText('Tried again. The waiting mails of 1 account are being read.'),
    ).toBeInTheDocument();
  });

  it('asks before it turns the free AI off, and turns it on at once', async () => {
    vi.mocked(api.post).mockResolvedValue({ onServer: true, switchedOff: true });
    show();
    const panel = await screen.findByRole('region', { name: 'Free AI' });
    expect(within(panel).queryByRole('button', { name: 'Try free AI now' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn the free AI off?' });
    expect(within(dialog).getByText(/The mails of the 2 accounts on it wait/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/admin/free-ai/switch', { off: true }),
    );

    cleanup();
    current = overview({ freeAI: { onServer: true, switchedOff: true } });
    vi.mocked(api.post).mockClear().mockResolvedValue({ onServer: true, switchedOff: false });
    show();
    const off = await screen.findByRole('region', { name: 'Free AI' });
    expect(within(off).getByText('Switched off')).toBeInTheDocument();
    fireEvent.click(within(off).getByRole('button', { name: 'Turn on' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/admin/free-ai/switch', { off: false }),
    );
  });

  it('shows no switch while the server has the free AI off', async () => {
    current = overview({ freeAI: { onServer: false, switchedOff: false } });
    show();
    const panel = await screen.findByRole('region', { name: 'Free AI' });
    expect(within(panel).getByText('Off on the server')).toBeInTheDocument();
    expect(within(panel).queryByRole('button')).toBeNull();
  });

  it("sends one account's waiting mails to the AI from the account's panel", async () => {
    current = overview({
      accounts: [ME, account({ waitingMails: 3, oldestWaitingAt: minutesAgo(2) })],
    });
    vi.mocked(api.post).mockResolvedValue({
      account: account({ waitingMails: 3, oldestWaitingAt: minutesAgo(2) }),
      offered: 3,
    });
    show(`/admin?tab=accounts&account=${PRIYA_ID}`);
    expect(await screen.findByText('3 waiting')).toBeInTheDocument();
    const panel = await screen.findByRole('dialog', { name: 'Priya Shah' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Read waiting mails now' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(`/api/admin/accounts/${PRIYA_ID}/read-waiting`),
     );
    expect(await within(panel).findByText('Sent 3 mails to the AI.')).toBeInTheDocument();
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

  it('shows the free AI state on the Overview tab and tries it again there', async () => {
    current = overview({ freeAIPauses: [PAUSE] });
    // As the server does: the pause has ended when the page asks again.
    vi.mocked(api.post).mockImplementation(async () => {
      current = overview();
      return { accounts: 0 };
    });
    // The old Admin › Free AI address opens the Admin page, where the free AI is now.
    show('/admin/money');
    expect(await screen.findByText('Paused for everyone')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Overview/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(await screen.findByRole('button', { name: 'Try free AI now' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/free-ai/retry'));
    expect(await screen.findByText('Tried again. No mails were waiting.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try free AI now' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Tried again. No mails were waiting.')).toBeInTheDocument();
  });

  it("an account's page shows its waiting mails and reads them now", async () => {
    current = overview({
      accounts: [ME, account({ waitingMails: 2, oldestWaitingAt: minutesAgo(3) })],
    });
    vi.mocked(api.post).mockResolvedValue({
      account: account({ waitingMails: 2, oldestWaitingAt: minutesAgo(3) }),
      offered: 0,
    });
    show(`/admin/accounts/${PRIYA_ID}`);
    const facts = await screen.findByRole('list', { name: 'Facts' });
    expect(within(facts).getByText('2 waiting for the AI')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Read waiting mails now' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(`/api/admin/accounts/${PRIYA_ID}/read-waiting`),
    );
    expect(await screen.findByText(/^None could go now/)).toBeInTheDocument();
  });
});
