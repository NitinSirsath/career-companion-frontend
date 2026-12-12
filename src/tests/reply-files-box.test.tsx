// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { ConversationDetail } from '../contracts/conversation';
import type { z } from 'zod';
import type { MailThreadSchema, SentFile } from '../contracts/mailbox';
import { FILE_COUNT_PROBLEM, FILE_TYPE_PROBLEM, FORGOT_FILE_NOTE } from '../lib/replyFiles';
import { makeConversation, makeConversationMail, makeMailMessage } from './fixtures';
import { writeReply } from './reply-editor';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    getGmailStatus: vi.fn(),
    getAISettings: vi.fn(),
  },
}));

import { routeTree } from '../routeTree.gen';

const PRIYA = 'Priya Nair <priya.nair@northwind.example>';
const REPLY_PATH = '/api/mailbox/threads/thread-1/replies';
const DRAFT_PATH = '/api/conversations/thread-1/reply-draft';
const SENT_FILES_PATH = '/api/mailbox/sent-files';

let detail: ConversationDetail;
let thread: z.input<typeof MailThreadSchema>;
let sentFiles: SentFile[];
const post = vi.mocked(api.post);
const sent = () => post.mock.calls.filter(([path]) => path === REPLY_PATH);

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

const box = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Reply to .*…/ }));
  return within(await screen.findByRole('form', { name: 'Reply' }));
};

/** The device's file picker: the hidden input the paperclip opens. */
const pick = (...files: File[]) => {
  const input = document.querySelector<HTMLInputElement>('form input[type="file"]');
  if (!input) throw new Error('No file picker');
  fireEvent.change(input, { target: { files } });
};

const pdf = (name: string, words = '%PDF-1.4') =>
  new File([words], name, { type: 'application/pdf' });

const sentCv: SentFile = {
  messageId: 'sent-9',
  partId: '1',
  filename: 'Nitin CV.pdf',
  mimeType: 'application/pdf',
  size: 120_000,
  sentAt: '2026-12-01T09:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  detail = {
    conversation: makeConversation(),
    mails: [makeConversationMail()],
    sentAt: [],
    replyChoices: [],
  };
  thread = {
    threadId: 'thread-1',
    subject: detail.conversation.subject,
    messages: [makeMailMessage()],
    replyTo: PRIYA,
  };
  sentFiles = [];
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.startsWith('/api/conversations/')) return detail;
    if (path.startsWith('/api/mailbox/threads/')) return thread;
    if (path === SENT_FILES_PATH) return { files: sentFiles };
    throw new ApiError('Not found', 'http', 404, 'NOT_FOUND');
  });
  post.mockImplementation(async (path: string) =>
    path === REPLY_PATH
      ? { id: 'sent-1', threadId: 'thread-1', sentAt: '2026-12-11T08:00:00.000Z' }
      : { seen: true },
  );
  vi.mocked(api.getGmailStatus).mockResolvedValue({
    connected: true,
    gmailEmail: 'me@example.com',
    status: 'CONNECTED',
    syncStatus: 'IDLE',
    lastSyncedAt: null,
    canSend: true,
  });
  vi.mocked(api.getAISettings).mockRejectedValue(new ApiError('n/a', 'http', 404));
});
afterEach(() => {
  cleanup();
});

describe('files on a reply (owner, 11 Dec 2026)', () => {
  it('sends a file from this device with the reply, then clears it', async () => {
    show('/mails/thread-1');
    const form = await box();
    await writeReply(form, 'Hi Priya, my CV is attached.');
    pick(pdf('CV.pdf'));
    const list = within(await form.findByRole('list', { name: 'Attached files' }));
    expect(list.getByText('CV.pdf')).toBeInTheDocument();
    expect(screen.queryByText(FORGOT_FILE_NOTE)).not.toBeInTheDocument();
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0][1]).toMatchObject({ files: [{ name: 'CV.pdf', data: btoa('%PDF-1.4') }] });
    expect(sent()[0][1]).not.toHaveProperty('sentFiles');
    // Files take longer to go up: the app waits longer for the answer.
    expect(sent()[0][3]).toBe(120_000);
    await waitFor(() => expect(form.queryByRole('list', { name: 'Attached files' })).toBeNull());
  });
