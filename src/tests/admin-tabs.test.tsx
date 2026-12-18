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

function answer(url: string) {
  if (url === '/api/admin') return overview();
  if (url === '/api/admin/free-ai-money')
    return { state: 'OK', todayUsd: 0.03, monthUsd: 1.63, limitUsd: 3, leftUsd: 1.37 };
  if (url === '/api/admin/messages') return { messages: [], alertDevices: {} };
  if (url === '/api/admin/invites') return { invites: [INVITE] };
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