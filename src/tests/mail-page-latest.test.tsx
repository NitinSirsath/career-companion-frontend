// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { ConversationDetail } from '../contracts/conversation';
import type { MailMessage } from '../contracts/mailbox';
import { companyBesideSender } from '../lib/mails';
import { routeTree } from '../routeTree.gen';
import { makeConversation, makeConversationMail, makeMailMessage } from './fixtures';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    getGmailStatus: vi.fn(),
    getAISettings: vi.fn(),
    listApplications: vi.fn(),
  },
}));

const PHONE_WIDTH = 375;
const LAPTOP_WIDTH = 1280;
const page = <T,>(items: T[]) => ({ items, metadata: { limit: 20, offset: 0, nextOffset: null } });

let detail: ConversationDetail;
let messages: MailMessage[];
let startWidth: number;

const setWidth = (width: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });

function show(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { user: { id: 'u', email: 'u@test.local', name: 'U' } },
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** A mail of the conversation from the user, `days` after Priya's first mail. */
const fromMe = (id: string, days: number, text: string) =>
  makeMailMessage({
    id,
    from: 'Me <me@example.com>',
    date: new Date(Date.parse('2026-10-11T05:12:00.000Z') + days * 86_400_000).toISOString(),
    sentByUser: true,
    text,
  });

/** A step done outside mail, so its main button is "Show Priya's mail". */
function stepOutsideMail() {
  const conversation = makeConversation();
  detail.conversation = {
    ...conversation,
    request: {
      ...conversation.request!,
      askKind: 'OUTSIDE_MAIL',
      canReply: false,
      deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  startWidth = window.innerWidth;
  setWidth(PHONE_WIDTH);
  detail = {
    conversation: makeConversation(),
    mails: [makeConversationMail()],
    sentAt: [],
    replyChoices: [],
  };
  messages = [makeMailMessage()];
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.startsWith('/api/conversations?')) return page([detail.conversation]);
    if (path.startsWith('/api/conversations/')) return detail;
    if (path.startsWith('/api/mailbox/threads/'))
      return {
        threadId: 'thread-1',
        subject: detail.conversation.subject,
        messages,
        replyTo: 'Priya Nair <priya.nair@northwind.example>',
      };
    throw new ApiError('Not found', 'http', 404, 'NOT_FOUND');
  });
  vi.mocked(api.post).mockResolvedValue({ seen: true });
  vi.mocked(api.getGmailStatus).mockResolvedValue({
    connected: true,
    gmailEmail: 'me@example.com',
    status: 'CONNECTED',
    syncStatus: 'IDLE',
    lastSyncedAt: null,
    canSend: true,
  });
  vi.mocked(api.getAISettings).mockRejectedValue(new ApiError('n/a', 'http', 404));
  vi.mocked(api.listApplications).mockResolvedValue(page([]));
});
afterEach(() => {
  cleanup();
  setWidth(startWidth);
});

describe('the newest mail (owner, 15 Dec 2026)', () => {
  it('opens the newest mail on a phone and marks it Latest; older mails stay one line', async () => {
    messages = [makeMailMessage(), fromMe('message-2', 1, 'Tuesday works for me.')];
    show('/mails/thread-1');
    const newest = await screen.findByRole('article', { name: /^Mail from You/ });
    expect(within(newest).getByText('Latest')).toBeInTheDocument();
    expect(within(newest).getByText('Tuesday works for me.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Open the mail from Priya Nair/ })).toBeVisible();
    expect(screen.queryByRole('article', { name: /^Mail from Priya Nair/ })).toBeNull();
  });

  it('shows the one mail of a conversation open, without "Latest"', async () => {
    show('/mails/thread-1');
    expect(await screen.findByRole('article', { name: /^Mail from Priya Nair/ })).toBeVisible();
    expect(screen.queryByText('Latest')).toBeNull();
  });
});

describe('"Show Priya\'s mail" opens a folded mail (owner, 15 Dec 2026)', () => {
  it('on a phone', async () => {
    stepOutsideMail();
    messages = [makeMailMessage(), fromMe('message-2', 1, 'I will do it this week.')];
    show('/mails/thread-1');
    const button = await screen.findByRole('button', { name: 'Show Priya’s mail' });
    expect(screen.queryByRole('article', { name: /^Mail from Priya Nair/ })).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByRole('article', { name: /^Mail from Priya Nair/ })).toBeVisible();
  });

  it('on a laptop, when the mail is older than the newest three', async () => {
    setWidth(LAPTOP_WIDTH);
    stepOutsideMail();
    messages = [
      makeMailMessage(),
      fromMe('message-2', 1, 'Thanks, I will.'),
      fromMe('message-3', 2, 'One question first.'),
      fromMe('message-4', 3, 'All clear now.'),
    ];
    show('/mails/thread-1');
    const button = await screen.findByRole('button', { name: 'Show Priya’s mail' });
    expect(screen.queryByRole('article', { name: /^Mail from Priya Nair/ })).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByRole('article', { name: /^Mail from Priya Nair/ })).toBeVisible();
  });
});

describe('the company beside the sender (owner, 15 Dec 2026)', () => {
  it('leaves out the company when the sender is the company', () => {
    expect(companyBesideSender('Strategy', 'Strategy')).toBeNull();
    expect(companyBesideSender('strategy', 'Strategy.')).toBeNull();
    expect(companyBesideSender('Priya Nair', 'Strategy')).toBe('Strategy');
    expect(companyBesideSender(null, 'Strategy')).toBe('Strategy');
    expect(companyBesideSender('Priya Nair', null)).toBeNull();
  });

  it('shows "Strategy" once in the phone pills', async () => {
    detail.conversation = {
      ...makeConversation(),
      sender: 'Strategy <no-reply@strategy.example>',
      company: 'Strategy',
    };
    show('/mails/thread-1');
    const pills = await screen.findByRole('group', { name: 'About this mail' });
    expect(within(pills).getAllByText('Strategy')).toHaveLength(1);
  });
});
