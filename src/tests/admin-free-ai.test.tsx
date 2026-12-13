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
