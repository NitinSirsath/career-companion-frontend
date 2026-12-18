// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { ConversationDetail, ConversationRequest } from '../contracts/conversation';
import { stepNote } from '../lib/jobStep';
import {
  isLinkedInMessages,
  LINKEDIN_NOTE,
  LINKEDIN_REPLY,
  linkedInChat,
} from '../lib/linkedInMessage';
import { NO_REPLY_SHORT } from '../lib/mailReply';
import { onLinkedIn, stepAction } from '../lib/nextStep';
import { makeConversation, makeConversationMail, makeMailMessage } from './fixtures';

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

/**
 * LinkedIn's mail "Priya Nair sent you a message" (owner, 14 Dec 2026): it holds the first words
 * only, so the step and the reply are on LinkedIn. Every person here is made up.
 */
const LINKEDIN = 'LinkedIn <messages-noreply@linkedin.com>';
const CHAT = 'https://www.linkedin.com/messaging/thread/2-AbC123xyz==/';
const MAIL_TEXT = [
  'Priya Nair sent you a message 3 days ago',
  '',
  'Hi, I am Priya fro...',
  '',
  'Reply https://www.linkedin.com/comm/messaging/thread/2-AbC123xyz==?lipi=urn%3Ali%3Apage&midToken=AQ-secret&trk=eml',
].join('\r\n');
const STEP = "Read Priya Nair's message on LinkedIn and reply there.";
const PHONE_WIDTH = 375;
const page = <T,>(items: T[]) => ({ items, metadata: { limit: 20, offset: 0, nextOffset: null } });

const asked = (more: Partial<ConversationRequest> = {}): ConversationRequest => ({
  ...makeConversation().request!,
  text: STEP,
  deadline: null,
  deadlinePrecision: null,
  askKind: 'OUTSIDE_MAIL',
  canReply: false,
  ...more,
});

const detailFrom = (sender: string, request = asked()): ConversationDetail => ({
  conversation: makeConversation({
    sender,
    subject: 'Priya Nair sent you a message 3 days ago',
    category: null,
    company: null,
    role: null,
    request,
  }),
  mails: [makeConversationMail({ sender, category: null, company: null, requestedAction: STEP })],
  sentAt: [],
  replyChoices: [],
});

describe('the chat in LinkedIn’s mail', () => {
  const message = makeMailMessage({ from: LINKEDIN, text: MAIL_TEXT });

  it('keeps only the chat’s own address: no tracking or sign-in parts', () => {
    expect(linkedInChat([message])).toBe(CHAT);
  });

  it('finds it in the HTML too, and takes the newest such mail', () => {
    const html = makeMailMessage({
      id: 'message-2',
      from: LINKEDIN,
      text: null,
      html: '<a href="https://www.linkedin.com/comm/messaging/thread/2-New456?trk=eml">Reply</a>',
    });
    expect(linkedInChat([message, html])).toBe(
      'https://www.linkedin.com/messaging/thread/2-New456/',
    );
  });

  it('is null for anyone else, and for a LinkedIn mail with no chat', () => {
    expect(linkedInChat([makeMailMessage({ text: MAIL_TEXT })])).toBeNull();
    expect(
      linkedInChat([
        makeMailMessage({ from: 'LinkedIn <jobs-noreply@linkedin.com>', text: MAIL_TEXT }),
      ]),
    ).toBeNull();
    expect(linkedInChat([makeMailMessage({ from: LINKEDIN, text: 'Try Premium' })])).toBeNull();
    expect(isLinkedInMessages('messages-noreply@LinkedIn.com')).toBe(true);
    expect(isLinkedInMessages(null)).toBe(false);
  });
});

describe('the step from it', () => {
  it('opens the chat as its one button, and closes with "I did this"', () => {
    const detail = detailFrom(LINKEDIN);
    expect(onLinkedIn(detail)).toBe(true);
    expect(stepAction(detail, new Date(2026, 11, 14))).toEqual({
      kind: 'linkedin',
      label: LINKEDIN_REPLY,
      threadId: 'thread-1',
      messageId: 'message-1',
    });
    expect(stepNote(detail.conversation.request!, false, false, true)).toBe(
      `When you've replied on LinkedIn, choose "I did this" in "⋯".`,
    );
    expect(stepNote(detail.conversation.request!, false, true, true)).toBe(
      `When you've replied on LinkedIn, choose "I did this".`,
    );
  });

  it('stays as before for any other sender no reply reaches', () => {
    const detail = detailFrom('Lumen Works <lumenworks@ats-mail.example>');
    expect(onLinkedIn(detail)).toBe(false);
    expect(stepAction(detail, new Date(2026, 11, 14))?.kind).toBe('show');
    expect(stepNote(detail.conversation.request!, false)).toBe(
      `This sender can't get a reply. When you've done it, choose "I did this" in "⋯".`,
    );
  });
});

describe('on the mail page', () => {
  let desktopWidth: number;
  let open: ReturnType<typeof vi.spyOn>;

  const setWidth = (width: number) =>
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });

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

  beforeEach(() => {
    vi.resetAllMocks();
    desktopWidth = window.innerWidth;
    open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const detail = detailFrom(LINKEDIN);
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path.startsWith('/api/conversations?')) return page([detail.conversation]);
      if (path.startsWith('/api/conversations/')) return detail;
      if (path.startsWith('/api/mailbox/threads/'))
        return {
          threadId: 'thread-1',
          subject: detail.conversation.subject,
          messages: [makeMailMessage({ from: LINKEDIN, text: MAIL_TEXT })],
          replyTo: LINKEDIN,
          canReply: false,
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
  });
  afterEach(() => {
    cleanup();
    open.mockRestore();
    setWidth(desktopWidth);
  });

  it('laptop: the reply place and the step both open the chat, with no tracking parts', async () => {
    show('/mails/thread-1');
    const notice = within(await screen.findByRole('region', { name: 'Reply' }));
    expect(notice.getByText(LINKEDIN_NOTE)).toBeInTheDocument();
    fireEvent.click(notice.getByRole('button', { name: LINKEDIN_REPLY }));
    expect(open).toHaveBeenLastCalledWith(CHAT, '_blank', 'noopener,noreferrer');

    expect(screen.getByText(STEP)).toBeInTheDocument();
    expect(
      screen.getByText(`When you've replied on LinkedIn, choose "I did this" in "⋯".`),
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: LINKEDIN_REPLY });
    expect(buttons).toHaveLength(2);
    // The step's own button, outside the reply place.
    const stepButton = buttons.find((button) => !button.closest('[aria-label="Reply"]'));
    open.mockClear();
    fireEvent.click(stepButton!);
    expect(open).toHaveBeenCalledWith(CHAT, '_blank', 'noopener,noreferrer');
  });

  it('phone: the bottom bar’s field opens the chat, and Open in Gmail stays', async () => {
    setWidth(PHONE_WIDTH);
    show('/mails/thread-1');
    const bar = within(await screen.findByRole('navigation', { name: 'Mail actions' }));
    const field = await bar.findByRole('button', { name: LINKEDIN_REPLY });
    expect(bar.queryByText(NO_REPLY_SHORT)).not.toBeInTheDocument();
    expect(bar.getByRole('button', { name: 'Open in Gmail' })).toBeInTheDocument();
    fireEvent.click(field);
    expect(open).toHaveBeenLastCalledWith(CHAT, '_blank', 'noopener,noreferrer');
  });
});
