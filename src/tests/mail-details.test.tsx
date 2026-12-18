// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { ConversationDetail } from '../contracts/conversation';
import type { z } from 'zod';
import type { MailThreadSchema } from '../contracts/mailbox';
import {
  makeApplication,
  makeConversation,
  makeConversationMail,
  makeEvent,
  makeMailMessage,
} from './fixtures';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    getGmailStatus: vi.fn(),
    getAISettings: vi.fn(),
    getApplication: vi.fn(),
    getApplicationEvents: vi.fn(),
    getApplicationActions: vi.fn(),
    answerDecline: vi.fn(),
  },
}));

// A sent reply is confirmed by a toast, which shows outside the page under test.
vi.mock('../components/ui/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/ui/toast')>()),
  showToast: vi.fn(),
}));

import { routeTree } from '../routeTree.gen';
import { showToast } from '../components/ui/toast';
import { chooseOption } from './choose';
import { throughGoogleSteps } from './googleSteps';
import { replyBox, replyDoc, replyWords, writeReply } from './reply-editor';

/** The reply was confirmed once, by the toast, and the box does not say it again. */
async function confirmedSent(form: ReturnType<typeof within>, note: string) {
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(note));
  expect(vi.mocked(showToast).mock.calls.filter(([title]) => title === note)).toHaveLength(1);
  expect(form.queryByText(note)).not.toBeInTheDocument();
}

const page = <T,>(items: T[]) => ({ items, metadata: { limit: 20, offset: 0, nextOffset: null } });
const reply = makeMailMessage({
  id: 'message-2',
  from: 'Me <me@example.com>',
  to: 'Priya Nair <priya.nair@northwind.example>',
  date: '2026-10-11T08:45:00.000Z',
  labels: ['Sent'],
  sentByUser: true,
  text: 'I am free on Tuesday after 2 PM.',
});

const PRIYA = 'Priya Nair <priya.nair@northwind.example>';
const DANIEL = 'Daniel Okafor <daniel.okafor@northwind.example>';
const LENA = 'Lena Fischer <lena.fischer@northwind.example>';
const REPLY_PATH = '/api/mailbox/threads/thread-1/replies';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let detail: ConversationDetail;
/** As the server sends it. */
let thread: z.input<typeof MailThreadSchema> | ApiError;
/** What the send call answers; an error is thrown. */
let sendAnswer: object | ApiError;
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const sent = () => post.mock.calls.filter(([path]) => path === REPLY_PATH);
const threadReads = () =>
  get.mock.calls.filter(([path]) => path.startsWith('/api/mailbox/threads/')).length;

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
  sendAnswer = { id: 'sent-1', threadId: 'thread-1', sentAt: '2026-10-11T08:45:00.000Z' };
  get.mockImplementation(async (path: string) => {
    if (path.startsWith('/api/conversations?')) return page([detail.conversation]);
    if (path.startsWith('/api/conversations/')) return detail;
    if (path.startsWith('/api/mailbox/threads/')) {
      if (thread instanceof ApiError) throw thread;
      return thread;
    }
    throw new ApiError('Not found', 'http', 404, 'NOT_FOUND');
  });
  post.mockImplementation(async (path: string) => {
    if (path !== REPLY_PATH) return { seen: true };
    if (sendAnswer instanceof ApiError) throw sendAnswer;
    return sendAnswer;
  });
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
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('job mail details', () => {
  it('shows the mail as Gmail has it beside what it needs, and ends the New mark', async () => {
    thread = {
      threadId: 'thread-1',
      subject: 'Interview: first round availability',
      messages: [
        makeMailMessage({
          labels: ['Inbox', 'Job search'],
          attachments: [
            { partId: '1', filename: 'JD.pdf', mimeType: 'application/pdf', size: 188_416 },
          ],
        }),
      ],
      replyTo: PRIYA,
    };
    // Opened by the ID of one of its emails, as an application timeline does.
    show('/mails/11111111-1111-4111-8111-111111111111');

    expect(
      await screen.findByRole('heading', { name: 'Interview: first round availability' }),
    ).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(breadcrumb.getByRole('link', { name: 'Mails' })).toHaveAttribute('href', '/mails');
    expect(breadcrumb.getByText('Northwind Robotics').closest('li')).toHaveAttribute(
      'aria-current',
      'page',
    );
    const article = await screen.findByRole('article');
    const mail = within(article);
    expect(mail.getByText('Priya Nair')).toBeInTheDocument();
    // The address shows on hover; Gmail labels are left out as noise.
    expect(mail.getByTitle('priya.nair@northwind.example')).toBeInTheDocument();
    expect(mail.getByText('to me')).toBeInTheDocument();
    expect(mail.queryByText('Job search')).not.toBeInTheDocument();
    expect(mail.getByText('Could you share the dates you are free next week?')).toBeInTheDocument();
    expect(mail.getByText('PDF · 184 KB')).toBeInTheDocument();
    expect(mail.getByRole('link', { name: 'Download JD.pdf' })).toHaveAttribute(
      'href',
      '/api/mailbox/messages/message-1/attachments/1',
    );
    expect(screen.getByText('1 mail')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Open email .* in Gmail$/ })).toHaveAttribute(
      'href',
      expect.stringContaining('thread-1'),
    );

    const panel = within(screen.getByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('Send your available dates')).toBeInTheDocument();
    // No Mark done: a reply-by-mail ask closes by itself (owner, 24 Oct 2026).
    expect(panel.queryByRole('button', { name: /^Mark done/ })).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument();
    expect(
      panel.getByText(
        'Closes when your reply answers it, or when you set the application to Rejected or Closed.',
      ),
    ).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Create application' })).toBeInTheDocument();
    // The AI's reading sits under the mail it read, not in the side panel.
    expect(panel.queryByText(/What the AI read/)).not.toBeInTheDocument();
    expect(mail.getByText('Asks you')).toBeInTheDocument();
    fireEvent.click(mail.getByRole('button', { name: /^AI read:/ }));
    // Each part of a value is whole, so a line breaks only between parts.
    expect(mail.getByText('First round,').closest('dd')).toHaveTextContent('First round, video');
    expect(mail.getByText(/not the mail's own words/)).toBeInTheDocument();

    // The mark ends with the conversation's own key, not the email ID in the URL.
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/conversations/thread-1/seen', {}),
    );
  });

  it('shows a step that needs the user with its light and one main button (owner, 30 Nov 2026)', async () => {
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const conversation = makeConversation();
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...conversation.request!,
          deadline: soon,
          deadlinePrecision: 'DATETIME',
          detail: 'Say which dates work next week.',
        },
      },
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('Needs you')).toBeInTheDocument();
    expect(panel.getByText('in 3 days')).toBeInTheDocument();
    expect(panel.getByText('Say which dates work next week.')).toBeInTheDocument();
    // The light runs round the step while it needs the user.
    const step = panel.getByRole('region', { name: 'Next step' });
    expect(step.closest('[data-lit]')).not.toBeNull();
    // Its one main button opens the reply box under the mail.
    fireEvent.click(panel.getByRole('button', { name: 'Reply to Priya' }));
    expect(await screen.findByRole('form', { name: 'Reply' })).toBeInTheDocument();
    cleanup();

    // Waiting on them: no light, no main button.
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...conversation.request!,
          state: 'REPLIED',
          repliedAt: '2026-10-11T09:00:00.000Z',
        },
      },
    };
    show('/mails/thread-1');
    const waiting = within(
      await screen.findByRole('complementary', { name: 'About this job mail' }),
    );
    expect(waiting.getByText('Waiting on Priya')).toBeInTheDocument();
    expect(waiting.getByRole('region', { name: 'Next step' }).closest('[data-lit]')).toBeNull();
    expect(waiting.queryByRole('button', { name: 'Reply to Priya' })).not.toBeInTheDocument();
  });

  it("shows the user's reply in its place, and lets a replied action be reopened", async () => {
    const { conversation } = detail;
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        isNew: false,
        sentCount: 1,
        request: {
          ...conversation.request!,
          state: 'REPLIED',
          repliedAt: '2026-10-11T08:45:00.000Z',
        },
      },
      sentAt: ['2026-10-11T08:45:00.000Z'],
    };
    thread = {
      threadId: 'thread-1',
      subject: 'Interview',
      messages: [makeMailMessage(), reply],
      replyTo: PRIYA,
    };
    show('/mails/thread-1');

    const mails = await screen.findAllByRole('article');
    expect(mails).toHaveLength(2);
    expect(within(mails[0]).getByText('Priya Nair')).toBeInTheDocument();
    expect(within(mails[1]).getByText('You')).toBeInTheDocument();
    expect(within(mails[1]).getByText('to Priya Nair')).toBeInTheDocument();
    expect(within(mails[1]).getByText('I am free on Tuesday after 2 PM.')).toBeInTheDocument();
    expect(screen.getByText('2 mails · 1 from you')).toBeInTheDocument();

    const panel = within(screen.getByRole('complementary', { name: 'About this job mail' }));
    // A replied step waits on them (owner, 30 Nov 2026): no green check, a dashed ring.
    expect(panel.getByText('Waiting on Priya')).toBeInTheDocument();
    expect(panel.queryByText(/We do not read what you wrote/)).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /^Mark done/ })).not.toBeInTheDocument();
    vi.mocked(api.patch).mockResolvedValue(detail.conversation);
    fireEvent.click(panel.getByRole('button', { name: /^Reopen/ }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'OPEN',
      }),
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it('closes an ask done outside mail with "I did this" in the panel\'s menu', async () => {
    const { conversation } = detail;
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: { ...conversation.request!, askKind: 'OUTSIDE_MAIL', canReply: false },
      },
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(
      panel.getByText(
        `This sender can't get a reply. When you've done it, choose "I did this" in "⋯".`,
      ),
    ).toBeInTheDocument();
    vi.mocked(api.patch).mockResolvedValue(detail.conversation);
    fireEvent.click(panel.getByRole('button', { name: 'More for Send your available dates' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'I did this' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'DONE',
      }),
    );
  });

  it('shows what the AI made of the reply: reading it, and a reply that does not answer', async () => {
    const { conversation } = detail;
    const replied = { ...conversation.request!, repliedAt: '2026-10-11T08:45:00.000Z' };
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: { ...replied, state: 'REPLIED', replyRead: 'WAITING' },
      },
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('Reading your reply')).toHaveClass('ai-shimmer');
    cleanup();

    detail = {
      ...detail,
      conversation: { ...conversation, request: { ...replied, replyRead: 'NOT_ANSWERED' } },
    };
    show('/mails/thread-1');
    const open = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(
      open.getByText(/^You replied .*, but your reply does not answer this yet\.$/),
    ).toBeInTheDocument();
  });

  it('waits for their reply after the user asked them a question (owner, 17 Nov 2026)', async () => {
    const { conversation } = detail;
    const replied = { ...conversation.request!, repliedAt: '2026-10-11T08:45:00.000Z' };
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: { ...replied, state: 'REPLIED', replyRead: 'ASKED_BACK' },
      },
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('Waiting on Priya')).toBeInTheDocument();
    expect(
      panel.getByText('You asked them a question. Waiting for their reply.'),
    ).toBeInTheDocument();
    expect(panel.queryByText('Needs you')).not.toBeInTheDocument();
    cleanup();

    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...replied,
          state: 'OPEN',
          replyRead: 'THEY_ANSWERED',
          theyAnsweredAt: '2026-10-12T09:00:00.000Z',
        },
      },
    };
    show('/mails/thread-1');
    const open = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    // Open again: the line on top says it needs the user (its date has passed in the fixture).
    expect(open.getByText(/^(Needs you|Overdue)$/)).toBeInTheDocument();
    expect(open.getByText(/^They answered your question Oct 12\. /)).toBeInTheDocument();
  });

  it('shows a declined step and asks before it closes the application', async () => {
    // A fixed "now", so the closing date never reads as "Today" or "Tomorrow".
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T12:00:00.000Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { conversation } = detail;
    const application = {
      id: '22222222-2222-4222-8222-222222222222',
      companyName: 'XYZ Technologies',
      jobTitle: 'Software Engineer',
      effectiveStatus: 'INTERVIEW' as const,
      archived: false,
      decline: { repliedAt: '2026-11-15T10:12:00.000Z', closesAt: '2026-11-18T10:12:00.000Z' },
      closedAfterDeclineAt: null,
    };
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        link: 'LINKED',
        application,
        request: {
          ...conversation.request!,
          state: 'DONE',
          closedReason: 'YOU_DECLINED',
          closedAt: '2026-11-15T10:12:00.000Z',
          closedByMessageId: 'sent-1',
        },
      },
    };
    vi.mocked(api.answerDecline).mockResolvedValue(
      makeApplication({ id: application.id, userStatus: 'CLOSED' }),
    );
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText(/^You declined/)).toBeInTheDocument();
    expect(
      panel.getByText('Your reply says you no longer want this job. Close the application?'),
    ).toBeInTheDocument();
    expect(panel.getByText('Closes by itself on Nov 18 if you do nothing.')).toBeInTheDocument();
    fireEvent.click(panel.getByRole('button', { name: 'Close it' }));
    await waitFor(() =>
      expect(api.answerDecline).toHaveBeenCalledWith(application.id, { answer: 'CLOSE' }),
    );
    cleanup();

    detail = {
      ...detail,
      conversation: {
        ...detail.conversation,
        application: {
          ...application,
          effectiveStatus: 'CLOSED',
          decline: null,
          closedAfterDeclineAt: '2026-11-18T10:20:00.000Z',
        },
      },
    };
    show('/mails/thread-1');
    const closed = within(
      await screen.findByRole('complementary', { name: 'About this job mail' }),
    );
    expect(closed.getByText('Closed after you declined by mail · Nov 18')).toBeInTheDocument();
    expect(closed.queryByRole('button', { name: 'Close it' })).not.toBeInTheDocument();
  });

  it('asks again by itself while the AI reads the reply, until it is read', async () => {
    const { conversation } = detail;
    const replied = { ...conversation.request!, repliedAt: '2026-10-11T08:45:00.000Z' };
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: { ...replied, state: 'REPLIED', replyRead: 'WAITING' },
      },
    };
    show('/mails/thread-1');
    await screen.findByText('Reading your reply');
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...replied,
          state: 'DONE',
          closedReason: 'YOUR_REPLY',
          closedAt: replied.repliedAt,
        },
      },
    };
    expect(
      await screen.findByText(/^Your reply answered it/, {}, { timeout: 6000 }),
    ).toBeInTheDocument();
  }, 10_000);

  it('says why a step closed, links the mail that closed it, and reopens it', async () => {
    const { conversation } = detail;
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...conversation.request!,
          state: 'DONE',
          closedReason: 'YOUR_REPLY',
          closedAt: '2026-10-11T08:45:00.000Z',
          closedByMessageId: 'reply-1',
        },
      },
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('Done')).toBeInTheDocument();
    expect(panel.getByText('Your reply answered it')).toBeInTheDocument();
    vi.mocked(api.patch).mockResolvedValue(detail.conversation);
    fireEvent.click(panel.getByRole('button', { name: /^Reopen/ }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'OPEN',
      }),
    );
  });

  it('shows a missed step in grey with why, and "Still open" where Reopen is', async () => {
    const due = new Date(2026, 10, 17, 11, 0).toISOString();
    const { conversation } = detail;
    detail = {
      ...detail,
      conversation: {
        ...conversation,
        request: {
          ...conversation.request!,
          deadline: due,
          deadlinePrecision: 'DATETIME',
          missed: { reason: 'DEADLINE_PASSED', since: new Date(2026, 10, 18, 11, 0).toISOString() },
        },
      },
      mails: [
        makeConversationMail({
          actionDeadline: 'Tuesday, Nov 17, 2026 05:30:00 AM +0000 GMT',
          actionDue: { at: due, precision: 'DATETIME' },
        }),
      ],
    };
    show('/mails/thread-1');
    const panel = within(await screen.findByRole('complementary', { name: 'About this job mail' }));
    expect(panel.getByText('was due Nov 17, 2026 11:00 AM')).toBeInTheDocument();
    expect(
      panel.getByText(
        'Its deadline passed, so this left Needs action by itself on Nov 18. Still open puts it back on your list for 7 days.',
      ),
    ).toBeInTheDocument();
    // Not past due, not red, and no "closes when" note of an open step.
    expect(panel.queryByText(/Past due|days late|Closes/)).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /^Reopen/ })).not.toBeInTheDocument();
    // The mail's raw date words are gone from Key dates.
    const dates = within(panel.getByRole('region', { name: 'Key dates' }));
    expect(dates.getByText('Reply by').nextElementSibling).toHaveTextContent(
      'Nov 17, 2026 11:00 AM · Missed',
    );
    expect(dates.getByText('In your own time.')).toBeInTheDocument();
    expect(screen.queryByText(/\+0000 GMT/)).not.toBeInTheDocument();
    vi.mocked(api.patch).mockResolvedValue(detail.conversation);
    fireEvent.click(panel.getByRole('button', { name: 'Still open: Send your available dates' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'OPEN',
      }),
    );
  });

  it('names the company, role, status and mail count under the title, and the way to Gmail', async () => {
    detail = {
      ...detail,
      conversation: makeConversation({
        link: 'LINKED',
        application: {
          id: '33333333-3333-4333-8333-333333333333',
          companyName: 'Northwind Robotics',
          jobTitle: 'Senior Platform Engineer',
          effectiveStatus: 'INTERVIEW',
          archived: false,
          decline: null,
          closedAfterDeclineAt: null,
        },
      }),
    };
    show('/mails/thread-1');
    const title = await screen.findByRole('heading', {
      name: 'Interview: first round availability',
    });
    const header = within(title.closest('header')!);
    // Laptop v2 (18 Nov 2026): "who · when" above the title, "For" the application under it, then
    // the facts as pills in one card.
    expect(header.getByText(/^Priya Nair · /)).toBeInTheDocument();
    expect(
      header.getByRole('link', { name: 'Northwind Robotics · Senior Platform Engineer' }),
    ).toHaveAttribute('href', '/applications/33333333-3333-4333-8333-333333333333');
    expect(header.getByText('Northwind Robotics')).toBeInTheDocument();
    expect(header.getByText('Interview')).toBeInTheDocument();
    expect(await header.findByText('1 mail')).toBeInTheDocument();
    expect(header.getByRole('link', { name: /in Gmail$/ })).toBeInTheDocument();
    expect(header.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
  });

  it('keeps the job panel when Gmail cannot be read', async () => {
    thread = new ApiError(
      'Gmail access ended. Reconnect Gmail.',
      'http',
      409,
      'GMAIL_NOT_CONNECTED',
    );
    show('/mails/thread-1');
    expect(await screen.findByText('Gmail access ended. Reconnect Gmail.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Gmail Sync' })).toBeInTheDocument();
    expect(screen.getByText('Send your available dates')).toBeInTheDocument();
  });

  it("shows the sender's HTML only in a frame that runs no script and loads nothing", async () => {
    thread = {
      threadId: 'thread-1',
      subject: 'Interview',
      messages: [
        makeMailMessage({
          text: null,
          html: '<p>Hello</p><img src="https://track.example/pixel.gif"><script>x</script>',
        }),
      ],
      replyTo: PRIYA,
    };
    show('/mails/thread-1');
    const frame = await screen.findByTitle('Mail text');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-forms');
    expect(frame.getAttribute('srcdoc')).toContain("default-src 'none'");
    expect(frame.getAttribute('srcdoc')).toContain('img-src data:"');
    // The mail's own markup never becomes part of the app's page.
    expect(document.querySelector('script')).toBeNull();
    expect(screen.queryByText('Hello')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show images' }));
    expect(screen.getByTitle('Mail text').getAttribute('srcdoc')).toContain(
      'img-src https: data:"',
    );
    expect(screen.queryByRole('button', { name: 'Show images' })).not.toBeInTheDocument();
  });
});

describe('the breadcrumb of a job mail', () => {
  it('names the subject when the mail has no application yet', async () => {
    detail.conversation = makeConversation({
      company: null,
      application: null,
      subject: 'Andy just messaged you',
    });
    thread = { ...thread, subject: 'Andy just messaged you' } as typeof thread;
    show('/mails/11111111-1111-4111-8111-111111111111');

    expect(
      await screen.findByRole('heading', { name: 'Andy just messaged you' }),
    ).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(breadcrumb.getByRole('link', { name: 'Mails' })).toBeInTheDocument();
    expect(breadcrumb.getByText('Andy just messaged you').closest('li')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('the breadcrumb of a linked mail', () => {
  it("names the application's company when the mail itself named none", async () => {
    detail.conversation = makeConversation({
      company: null,
      link: 'LINKED',
      application: {
        id: '22222222-2222-4222-8222-222222222222',
        companyName: 'Infosys Limited',
        jobTitle: null,
        effectiveStatus: null,
        archived: false,
        decline: null,
        closedAfterDeclineAt: null,
      },
    });
    show('/mails/11111111-1111-4111-8111-111111111111');

    const company = await screen.findByText('Infosys Limited', { selector: 'nav li > span' });
    expect(company.closest('li')).toHaveAttribute('aria-current', 'page');
  });
});

describe('a mail that is not a job mail', () => {
  it('shows the conversation only', async () => {
    thread = {
      threadId: 'gmail-9',
      subject: 'Sunday lunch?',
      messages: [
        makeMailMessage({ from: 'Meera <meera@family.example>', text: 'Are you coming?' }),
      ],
      replyTo: 'Meera <meera@family.example>',
    };
    show('/mails/gmail/gmail-9');
    expect(await screen.findByRole('heading', { name: 'Sunday lunch?' })).toBeInTheDocument();
    expect(screen.getByText('Are you coming?')).toBeInTheDocument();
    expect(screen.getByText('Not a job mail')).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumb).getByRole('link', { name: 'Gmail' })).toHaveAttribute(
      'href',
      '/mails?tab=gmail',
    );
    expect(within(breadcrumb).getByText('Sunday lunch?').closest('li')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('button', { name: 'Create application' })).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/conversations'),
      expect.anything(),
    );
    expect(api.post).not.toHaveBeenCalled();
    // A plain Gmail mail can be answered from here too.
    fireEvent.click(screen.getByRole('button', { name: /^Reply to Meera…/ }));
    expect(
      within(await screen.findByRole('form', { name: 'Reply' })).getByText('Meera'),
    ).toBeInTheDocument();
  });
});

describe('replying from the mail details page', () => {
  /** Opens the docked reply box, which waits as one line until the user starts a reply. */
  const box = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^Reply to .*…/ }));
    return within(await screen.findByRole('form', { name: 'Reply' }));
  };
  const write = (form: Awaited<ReturnType<typeof box>>, text: string) => writeReply(form, text);

  it('puts the cursor in the reply when the box opens, by click or by "R"', async () => {
    show('/mails/thread-1');
    const form = await box();
    await waitFor(async () => expect(await replyBox(form)).toHaveFocus());
    cleanup();
    show('/mails/thread-1');
    await screen.findByRole('button', { name: /^Reply to .*…/ });
    fireEvent.keyDown(document.body, { key: 'r' });
    await waitFor(async () => expect(await replyBox()).toHaveFocus());
  });

  it('has one way into the reply: the closed bar, with the AI help inside the box', async () => {
    show('/mails/thread-1');
    fireEvent.click(await screen.findByRole('button', { name: /^Reply to .*…/ }));
    expect(screen.queryByRole('button', { name: 'Reply with AI' })).not.toBeInTheDocument();
    const form = within(await screen.findByRole('form', { name: 'Reply' }));
    // The text has the focus; the AI start waits under it.
    await waitFor(async () => expect(await replyBox(form)).toHaveFocus());
    expect(await form.findByRole('group', { name: 'Start with AI' })).toBeInTheDocument();
  });

  it('closes the open box with × or Esc on a laptop, keeps the text and returns the focus', async () => {
    show('/mails/thread-1');
    const form = await box();
    await write(form, 'Tuesday works for me.');
    fireEvent.keyDown(await replyBox(form), { key: 'Escape' });
    expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
    // The closed bar says a draft is kept, and has the focus back.
    const bar = await screen.findByRole('button', { name: /^Draft to Priya Nair/ });
    await waitFor(() => expect(bar).toHaveFocus());
    fireEvent.click(bar);
    const again = within(await screen.findByRole('form', { name: 'Reply' }));
    expect(await replyWords(again)).toBe('Tuesday works for me.');
    fireEvent.click(again.getByRole('button', { name: 'Close reply' }));
    expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('opens the reply box from the Reply button next to the title', async () => {
    show('/mails/thread-1');
    await screen.findByRole('button', { name: /^Reply to .*…/ });
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await waitFor(async () => expect(await replyBox()).toHaveFocus());
  });

  it('says who the reply goes to and offers no way to change it', async () => {
    show('/mails/thread-1');
    const form = await box();
    expect(form.getByText('To').nextElementSibling).toHaveTextContent('Priya Nair');
    expect(form.queryByRole('textbox', { name: /^to/i })).not.toBeInTheDocument();
    // Under the reply card: what to know before sending.
    expect(screen.getByText(/^Sent from your Gmail, in this conversation\./)).toBeInTheDocument();
    // Gmail itself stays one click away.
    expect(form.getByRole('link', { name: /^Reply to email .* in Gmail$/ })).toBeInTheDocument();
  });

  it('sends the reply once with its own ID, then shows it sent and reads the conversation again', async () => {
    show('/mails/thread-1');
    const form = await box();
    await replyBox(form);
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    expect(await form.findByText('Write your reply.')).toBeInTheDocument();
    expect(sent()).toHaveLength(0);

    const reads = threadReads();
    await write(form, 'I am free on Tuesday after 2 PM.');
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    await confirmedSent(form, 'Reply sent to Priya Nair.');
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toEqual([
      REPLY_PATH,
      { replyId: expect.stringMatching(UUID), doc: replyDoc('I am free on Tuesday after 2 PM.') },
      undefined,
      60_000,
    ]);
    expect(await replyWords(form)).toBe('');
    await waitFor(() => expect(threadReads()).toBeGreaterThan(reads));
  });

  it('gives the next reply a new ID', async () => {
    show('/mails/thread-1');
    const form = await box();
    for (const text of ['First.', 'Second.']) {
      await write(form, text);
      fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
      await waitFor(async () => expect(await replyWords(form)).toBe(''));
    }
    const ids = sent().map(([, body]) => (body as { replyId: string }).replyId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  describe('when other people are on the mail', () => {
    beforeEach(() => {
      thread = {
        threadId: 'thread-1',
        subject: 'Interview',
        messages: [makeMailMessage({ to: `me@example.com, ${DANIEL}`, cc: LENA })],
        replyTo: PRIYA,
        replyCc: [DANIEL, LENA],
      };
    });

    it('names them on the mail and replies to all of them unless the user says not', async () => {
      show('/mails/thread-1');
      const form = await box();
      expect(
        within(screen.getByRole('article')).getByText('to me, Daniel Okafor · cc Lena Fischer'),
      ).toBeInTheDocument();
      expect(form.getByText('Reply to all · 3 people')).toBeInTheDocument();
      expect(form.getByText('To').nextElementSibling).toHaveTextContent('Priya Nair');
      expect(form.getByText('Cc').parentElement).toHaveTextContent('CcDaniel OkaforLena Fischer');
      // The two choices are all there is: no address can be typed. The other text field is the
      // optional line for the AI, under the empty reply.
      await replyBox(form);
      expect(
        form.getAllByRole('textbox').map((box) => box.getAttribute('aria-label') ?? box.id),
      ).toHaveLength(2);
      expect(await replyBox(form)).toBeInTheDocument();
      expect(form.getByLabelText('Tell AI what to say (optional)')).toBeInTheDocument();

      await write(form, 'Tuesday works.');
      fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
      await confirmedSent(form, 'Reply sent to Priya Nair, Daniel Okafor and Lena Fischer.');
      expect(sent()[0][1]).toEqual({
        replyId: expect.stringMatching(UUID),
        doc: replyDoc('Tuesday works.'),
        toAll: true,
      });
    });

    it('goes to the sender alone when the user chooses that, says who is left out, and can go back', async () => {
      show('/mails/thread-1');
      const form = await box();
      await chooseOption(
        form.getByRole('combobox', { name: 'Who gets this reply' }),
        'Reply only to Priya Nair',
      );
      expect(form.getByText('Reply only to Priya Nair')).toBeInTheDocument();
      expect(form.queryByText('Cc')).not.toBeInTheDocument();
      expect(
        form.getByText('Daniel Okafor and Lena Fischer will not get this reply.'),
      ).toBeInTheDocument();

      await write(form, 'A question first.');
      fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
      await confirmedSent(form, 'Reply sent to Priya Nair.');
      expect(sent()[0][1]).toEqual({
        replyId: expect.stringMatching(UUID),
        doc: replyDoc('A question first.'),
      });

      // Going back changes the next reply; the sent one was confirmed for who got it.
      await chooseOption(
        form.getByRole('combobox', { name: 'Who gets this reply' }),
        'Reply to all · 3 people',
      );
      expect(form.getByText('Reply to all · 3 people')).toBeInTheDocument();
      expect(form.getByText('Cc')).toBeInTheDocument();
      expect(showToast).toHaveBeenCalledTimes(1);
    });
  });

  it('offers no choice when nobody else is on the mail', async () => {
    show('/mails/thread-1');
    const form = await box();
    expect(within(await screen.findByRole('article')).getByText('to me')).toBeInTheDocument();
    expect(form.queryByRole('combobox', { name: 'Who gets this reply' })).not.toBeInTheDocument();
    expect(form.queryByText('Cc')).not.toBeInTheDocument();
  });

  it.each([
    ['the server could not confirm it', new ApiError('x', 'http', 502, 'MAIL_REPLY_UNCONFIRMED')],
    ['the request timed out', new ApiError('The request timed out.', 'timeout')],
    ['the connection was lost', new ApiError('Network error', 'network')],
  ])('sends nothing again by itself when %s', async (_label, failure) => {
    sendAnswer = failure;
    show('/mails/thread-1');
    const form = await box();
    await write(form, 'I am free on Tuesday.');
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));

    expect(await form.findByRole('alert')).toHaveTextContent(
      'Could not confirm that your reply was sent',
    );
    expect(form.getByRole('alert')).toHaveTextContent(
      'Check the conversation before you send it again',
    );
    expect(await replyWords(form)).toBe('I am free on Tuesday.');
    expect(form.queryByRole('button', { name: 'Send reply' })).not.toBeInTheDocument();
    expect(sent()).toHaveLength(1);

    const reads = threadReads();
    fireEvent.click(form.getByRole('button', { name: 'Check the conversation' }));
    await waitFor(() => expect(threadReads()).toBeGreaterThan(reads));
    expect(sent()).toHaveLength(1);

    // Sending again is the user's decision, and a new reply.
    sendAnswer = { id: 'sent-2', threadId: 'thread-1', sentAt: '2026-10-11T08:50:00.000Z' };
    fireEvent.click(form.getByRole('button', { name: 'Send again' }));
    await confirmedSent(form, 'Reply sent to Priya Nair.');
    const [first, second] = sent().map(([, body]) => body as { replyId: string; doc: unknown });
    expect(second.doc).toEqual(replyDoc('I am free on Tuesday.'));
    expect(second.replyId).not.toBe(first.replyId);
  });

  it('says so when nothing was sent, and sends the same reply on the next try', async () => {
    sendAnswer = new ApiError(
      'Gmail is busy. Nothing was sent. Try again.',
      'http',
      502,
      'GMAIL_UNAVAILABLE',
    );
    show('/mails/thread-1');
    const form = await box();
    await write(form, 'I am free on Tuesday.');
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    expect(await form.findByRole('alert')).toHaveTextContent(
      'Gmail is busy. Nothing was sent. Try again.',
    );
    expect(await replyWords(form)).toBe('I am free on Tuesday.');

    sendAnswer = { id: 'sent-1', threadId: 'thread-1', sentAt: '2026-10-11T08:45:00.000Z' };
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    await confirmedSent(form, 'Reply sent to Priya Nair.');
    const [first, second] = sent().map(([, body]) => (body as { replyId: string }).replyId);
    expect(second).toBe(first);
  });

  it('offers "Allow sending" when Gmail is connected for reading only, and comes back to this mail', async () => {
    vi.mocked(api.getGmailStatus).mockResolvedValue({
      connected: true,
      gmailEmail: 'you@gmail.com',
      status: 'CONNECTED',
      syncStatus: 'IDLE',
      lastSyncedAt: null,
      canSend: false,
    });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    show('/mails/thread-1');
    const notice = within(await screen.findByRole('region', { name: 'Reply' }));
    expect(notice.getByText(/may read your Gmail, but not send from it yet/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
    expect(notice.getByRole('link', { name: /^Reply to email .* in Gmail$/ })).toBeInTheDocument();

    fireEvent.click(notice.getByRole('button', { name: 'Allow sending' }));
    await throughGoogleSteps();
    expect(assign).toHaveBeenCalledWith('/api/gmail/connect?returnTo=%2Fmails%2Fthread-1');
    expect(sent()).toHaveLength(0);
  });

  it('switches to "Allow sending" when the server says the connection may not send', async () => {
    sendAnswer = new ApiError(
      'Allow sending to reply from here.',
      'http',
      403,
      'GMAIL_SEND_NOT_ALLOWED',
    );
    show('/mails/thread-1');
    const form = await box();
    await write(form, 'I am free on Tuesday.');
    vi.mocked(api.getGmailStatus).mockResolvedValue({
      connected: true,
      gmailEmail: 'you@gmail.com',
      status: 'CONNECTED',
      syncStatus: 'IDLE',
      lastSyncedAt: null,
      canSend: false,
    });
    fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByRole('button', { name: 'Allow sending' })).toBeInTheDocument();
  });

  it('has no reply box when nobody else wrote in the conversation', async () => {
    thread = { threadId: 'thread-1', subject: 'Interview', messages: [reply], replyTo: null };
    show('/mails/thread-1');
    const notice = within(await screen.findByRole('region', { name: 'Reply' }));
    expect(notice.getByText(/Nobody else wrote in this conversation/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
  });
});

describe('application page', () => {
  it('lists its conversations and opens a mail from the timeline, with no Agenda link', async () => {
    const application = makeApplication({ id: 'app-1', companyName: 'Northwind Robotics' });
    vi.mocked(api.getApplication).mockResolvedValue(application);
    vi.mocked(api.getApplicationActions).mockResolvedValue(page([]));
    vi.mocked(api.getApplicationEvents).mockResolvedValue(
      page([
        makeEvent({
          emailId: 'email-7',
          sourceEmail: {
            id: 'email-7',
            subject: 'We received your application',
            sender: 'careers@northwind.example',
            receivedAt: '2026-10-03T10:50:00.000Z',
          },
        }),
      ]),
    );
    show('/applications/app-1');

    // The top bar says where the page sits: the list above it, then the company.
    const company = await screen.findByText('Northwind Robotics', { selector: 'nav li > span' });
    expect(company.closest('li')).toHaveAttribute('aria-current', 'page');
    const breadcrumb = company.closest('nav')!;
    expect(breadcrumb).toHaveAccessibleName('Breadcrumb');
    expect(within(breadcrumb).getByRole('link', { name: 'Applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
    expect(breadcrumb.closest('header')).toContainElement(
      screen.getByRole('button', { name: 'Account menu' }),
    );

    const section = within(await screen.findByRole('region', { name: 'Conversations' }));
    const subject = await section.findByRole('link', {
      name: 'Interview: first round availability',
    });
    expect(subject).toHaveAttribute('href', '/mails/thread-1');
    expect(section.getByText('Needs action')).toBeInTheDocument();
    // The list here only shows: its buttons are on the Mails page.
    expect(section.queryByRole('button')).not.toBeInTheDocument();
    expect(section.queryByText('Application')).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      expect.stringContaining('application=app-1'),
      expect.anything(),
    );

    // A history row names its mail and links to it.
    expect(
      await screen.findByRole('link', {
        name: 'Mail from careers@northwind.example: We received your application',
      }),
    ).toHaveAttribute('href', '/mails/email-7');
    // The menu has an Agenda entry; the application page itself links to no Agenda.
    expect(
      within(screen.getByRole('main')).queryByRole('link', { name: /agenda/i }),
    ).not.toBeInTheDocument();
  });
});
