// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '../api/client';
import type { Conversation } from '../contracts/conversation';
import type { MailboxThread } from '../contracts/mailbox';
import { makeConversation } from './fixtures';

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

// The page under test has no toast list: what a toast would say is read from the call.
vi.mock('../components/ui/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/ui/toast')>()),
  showToast: vi.fn(),
}));

import { routeTree } from '../routeTree.gen';
import { chooseOption, pressOption } from './choose';
import { listSearch } from '../lib/listMemory';
import { showToast } from '../components/ui/toast';

const APP_ID = '33333333-3333-4333-8333-333333333333';
const page = <T,>(items: T[], nextOffset: number | null = null) => ({
  items,
  metadata: { limit: 20, offset: 0, nextOffset },
});
const thread = (overrides: Partial<MailboxThread> = {}): MailboxThread => ({
  threadId: 'gmail-1',
  subject: 'Security alert',
  from: 'Google <no-reply@accounts.google.com>',
  date: '2026-10-11T03:45:00.000Z',
  snippet: 'A new sign-in on Mac. If this wasn&#39;t you, check it',
  messageCount: 1,
  unread: false,
  conversationKey: null,
  ...overrides,
});

let conversations: Conversation[];
let inbox: Record<string, { items: MailboxThread[]; nextPageToken: string | null }>;
let summary: { needsAction: number; pastDue: number; missed: number };
const get = vi.mocked(api.get);
const listCalls = () =>
  get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/conversations?'));

let router: ReturnType<typeof createRouter>;
function show(path = '/mails') {
  router = createRouter({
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
const row = async (subject: string) =>
  within((await screen.findByRole('link', { name: subject })).closest<HTMLElement>('li')!);
/** Opens the Filters menu of the Mails toolbar. */
const openFilters = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
  return screen.findByRole('dialog', { name: 'Filters' });
};
/** Opens a row's "…" menu and returns its items' names. */
const openRowMenu = async (cells: ReturnType<typeof within>) => {
  fireEvent.click(cells.getByRole('button', { name: /^Actions for/ }));
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
};

beforeEach(() => {
  vi.resetAllMocks();
  conversations = [makeConversation()];
  summary = { needsAction: 1, pastDue: 1, missed: 0 };
  inbox = { '': { items: [thread()], nextPageToken: null } };
  get.mockImplementation(async (path: string) => {
    if (path.startsWith('/api/conversations?')) return page(conversations);
    if (path.startsWith('/api/conversations/summary')) return summary;
    if (path.startsWith('/api/mailbox/threads')) {
      const token = new URLSearchParams(path.split('?')[1]).get('pageToken') ?? '';
      return inbox[token];
    }
    throw new ApiError('Not found', 'http', 404, 'NOT_FOUND');
  });
  vi.mocked(api.getGmailStatus).mockResolvedValue({
    connected: true,
    gmailEmail: 'you@gmail.com',
    status: 'CONNECTED',
    syncStatus: 'IDLE',
    lastSyncedAt: null,
  });
  vi.mocked(api.getAISettings).mockRejectedValue(new ApiError('n/a', 'http', 404));
});
afterEach(cleanup);

describe('home and navigation', () => {
  it('lands on the Dashboard, and lists it first in the menu', async () => {
    show('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening)/ }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dashboard');
    // Agenda is not in the menu until it works; settings sit in their own group after the daily
    // pages. Phones have a tab bar of their own (see phone.test.tsx).
    const sidebar = screen.getByRole('navigation', { name: 'Main' });
    expect(
      within(sidebar)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Dashboard',
      'Mails',
      'Applications',
      'Gmail sync',
      'AI providers',
      'NorthList Apply',
    ]);
    expect(within(sidebar).getByText('Settings')).toBeInTheDocument();
  });

  it('names the page in the top bar, with the logo and the account button', async () => {
    show('/mails');
    expect(await screen.findByRole('heading', { name: 'Mails' })).toBeInTheDocument();
    const logo = screen.getByRole('link', { name: 'NorthList' });
    expect(logo).toHaveAttribute('href', '/dashboard');
    const bar = within(logo.closest('header')!);
    expect(
      within(bar.getByRole('navigation', { name: 'Breadcrumb' }))
        .getByText('Mails')
        .closest('li'),
    ).toHaveAttribute('aria-current', 'page');
    expect(bar.getByRole('button', { name: 'Account menu' })).toBeInTheDocument();
  });

  it('shrinks the side menu to icons and remembers it', async () => {
    localStorage.removeItem('career-companion-menu');
    show('/mails');
    fireEvent.click(await screen.findByRole('button', { name: 'Collapse menu' }));
    expect(screen.getByRole('button', { name: 'Expand menu' })).toBeInTheDocument();
    expect(localStorage.getItem('career-companion-menu')).toBe('collapsed');
    // The links keep their names for screen readers while only icons show.
    const [sidebar] = screen.getAllByRole('navigation', { name: 'Main' });
    expect(within(sidebar).getByRole('link', { name: 'Applications' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand menu' }));
    expect(localStorage.getItem('career-companion-menu')).toBe('open');
  });

  it('starts with icons only at tablet width, until the user chooses', async () => {
    const tablet = (query: string) => ({
      matches: query.includes('max-width: 1199.98px'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal('matchMedia', tablet);
    try {
      localStorage.removeItem('career-companion-menu');
      show('/mails');
      expect(await screen.findByRole('button', { name: 'Expand menu' })).toBeInTheDocument();
      expect(localStorage.getItem('career-companion-menu')).toBeNull();
      cleanup();

      // A choice the user made wins over the width.
      localStorage.setItem('career-companion-menu', 'open');
      show('/mails');
      expect(await screen.findByRole('button', { name: 'Collapse menu' })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem('career-companion-menu');
    }
  });

  it('keeps Account, the theme and Log out in one account menu', async () => {
    show('/mails');
    fireEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    expect(await screen.findByRole('menuitem', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'System',
      'Light',
      'Dark',
    ]);
  });

  it('remembers the list filters, so the breadcrumb on a mail returns to the same view', async () => {
    show('/mails?request=open&unseen=true');
    expect(await screen.findByRole('heading', { name: 'Mails' })).toBeInTheDocument();
    expect(listSearch('/mails')).toEqual({ request: 'open', unseen: true });
  });

  it('shows only "Coming soon" on the Agenda, and none of the earlier Agenda page', async () => {
    show('/agenda');
    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
    expect(
      screen.getByText(/each date is shown on its mail, on the Mails page/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Upcoming|Needs review/ })).not.toBeInTheDocument();
    // The page itself asks nothing; the app's frame asks only for messages from NorthList.
    expect(get.mock.calls.filter(([url]) => url !== '/api/messages')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Open Mails' }));
    expect(await screen.findByRole('heading', { name: 'Mails' })).toBeInTheDocument();
  });
});

describe('alerts close when their page opens', () => {
  const shown = (tag: string) => ({ tag, close: vi.fn() });
  let alerts: ReturnType<typeof shown>[];
  let getNotifications: ReturnType<typeof vi.fn>;

  // A browser with alerts, its service worker showing `alerts`.
  beforeEach(() => {
    alerts = [shown('needs-action'), shown('mail-thread-1'), shown('mail-thread-2')];
    getNotifications = vi.fn(async ({ tag }: { tag: string }) =>
      alerts.filter((alert) => alert.tag === tag),
    );
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => ({ getNotifications }) },
    });
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('Notification', { permission: 'granted' });
  });
  afterEach(() => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    vi.unstubAllGlobals();
  });

  it('the Mails page closes "3 mails need you"', async () => {
    show('/mails');
    await waitFor(() => expect(alerts[0].close).toHaveBeenCalled());
    expect(getNotifications).toHaveBeenCalledWith({ tag: 'needs-action' });
    expect(alerts[1].close).not.toHaveBeenCalled();
  });

  it("a mail's page closes the alert about that mail only", async () => {
    show('/mails/thread-1');
    await waitFor(() => expect(alerts[1].close).toHaveBeenCalled());
    expect(alerts[0].close).not.toHaveBeenCalled();
    expect(alerts[2].close).not.toHaveBeenCalled();
  });
});

describe('Job mails tab', () => {
  it('shows a new job mail with its action and a one-click Create application', async () => {
    show();
    const cells = await row('Interview: first round availability');
    expect(cells.getByText('New')).toBeInTheDocument();
    // Laptop v2 (18 Nov 2026): the person first, then the subject on the same line; one grey line
    // for the ask. The company leads the right column in the text colour, even with no application
    // (owner, 17 Nov 2026), so "Not linked" is not needed there.
    expect(cells.getByText('Priya Nair').parentElement).toHaveTextContent(
      /^NewPriya NairInterview: first round availability$/,
    );
    const company = cells.getByText('Northwind Robotics');
    expect(company).toHaveClass('font-medium', 'text-text-primary');
    expect(cells.getByText(/Send your available dates/)).toBeInTheDocument();
    // One list, newest first: no "Needs action" tag on each row; the blue arrow marks the step.
    expect(cells.queryByText('Needs action')).not.toBeInTheDocument();
    // The fixture's deadline has passed: the request stays open and says so.
    expect(cells.getByText('Past due · Oct 13, 2026')).toHaveClass('text-danger-text');
    expect(cells.queryByText('Not linked')).not.toBeInTheDocument();
    expect(
      cells.getByRole('link', { name: 'Interview: first round availability' }),
    ).toHaveAttribute('href', '/mails/thread-1');
    expect(screen.getByRole('tab', { name: /^Job mails/ })).toHaveTextContent(/^Job mails\s*1$/);

    vi.mocked(api.post).mockResolvedValue({});
    fireEvent.click(cells.getByRole('button', { name: 'Create application' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/conversations/thread-1/application', {}),
    );
  });

  it('shows a linked application with its stage, and "Update" for a status mail', async () => {
    conversations = [
      makeConversation({
        isNew: false,
        category: 'FOLLOW_UP',
        request: null,
        link: 'LINKED',
        application: {
          id: APP_ID,
          companyName: 'Umbrella Labs',
          jobTitle: 'Product Analyst',
          effectiveStatus: 'APPLIED',
          archived: false,
          decline: null,
          closedAfterDeclineAt: null,
        },
      }),
    ];
    show();
    const cells = await row('Interview: first round availability');
    // No third grey line with the mail's type any more (laptop v2, 18 Nov 2026).
    expect(cells.queryByText(/· Update ·/)).not.toBeInTheDocument();
    expect(cells.getByText('Nothing needed')).toBeInTheDocument();
    expect(cells.queryByText('New')).not.toBeInTheDocument();
    expect(cells.getByRole('link', { name: 'Umbrella Labs' })).toHaveAttribute(
      'href',
      `/applications/${APP_ID}`,
    );
    expect(cells.getByText('Applied')).toBeInTheDocument();
    // No big buttons in a row: only its "…" menu.
    expect(cells.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Actions for Interview: first round availability',
    ]);
  });

  it('has no Mark done: a reply-by-mail ask closes by itself', async () => {
    show();
    expect(await openRowMenu(await row('Interview: first round availability'))).toEqual([
      'Open in Gmail',
    ]);
  });

  it('offers "I did this" on an ask done outside mail, and reopens a closed one with its reason', async () => {
    const outside = makeConversation();
    conversations = [{ ...outside, request: { ...outside.request!, askKind: 'OUTSIDE_MAIL' } }];
    vi.mocked(api.patch).mockResolvedValue(makeConversation());
    show();
    await openRowMenu(await row('Interview: first round availability'));
    pressOption(screen.getByRole('menuitem', { name: 'I did this' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'DONE',
      }),
    );
    cleanup();

    const done = makeConversation();
    conversations = [
      {
        ...done,
        request: { ...done.request!, state: 'DONE', closedReason: 'YOUR_REPLY', closedAt: null },
      },
    ];
    show();
    const cells = await row('Interview: first round availability');
    // A done step is grey, with its reason.
    expect(cells.getByText(/Send your available dates/).closest('p')).toHaveClass(
      'text-text-secondary',
    );
    expect(cells.getByText('Your reply answered it')).toBeInTheDocument();
    await openRowMenu(cells);
    pressOption(screen.getByRole('menuitem', { name: 'Reopen' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenLastCalledWith(
        '/api/conversations/thread-1/request',
        expect.objectContaining({ state: 'OPEN' }),
      ),
    );
  });

  it('offers "Reopen" after the user replied', async () => {
    const replied = makeConversation({ sentCount: 1 });
    conversations = [
      {
        ...replied,
        request: { ...replied.request!, state: 'REPLIED', repliedAt: '2026-10-09T10:00:00.000Z' },
      },
    ];
    show();
    const cells = await row('Interview: first round availability');
    expect(cells.getByText(/^You replied /)).toBeInTheDocument();
    expect(await openRowMenu(cells)).toEqual(['Reopen', 'Open in Gmail']);
  });

  it('asks for the company when the AI could not read one', async () => {
    conversations = [makeConversation({ company: null, role: null })];
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiError('Enter the company name.', 'http', 400, 'COMPANY_REQUIRED'),
    );
    show();
    const cells = await row('Interview: first round availability');
    fireEvent.click(cells.getByRole('button', { name: 'Create application' }));
    const company = await cells.findByLabelText('Company name');
    fireEvent.click(cells.getByRole('button', { name: 'Create application' }));
    expect(await cells.findByText('Enter the company name.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);

    vi.mocked(api.post).mockResolvedValue({});
    fireEvent.change(company, { target: { value: ' Northwind ' } });
    fireEvent.click(cells.getByRole('button', { name: 'Create application' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith('/api/conversations/thread-1/application', {
        companyName: 'Northwind',
      }),
    );
  });

  it('offers only the applications that fit when there is more than one', async () => {
    conversations = [makeConversation({ link: 'NEEDS_REVIEW' })];
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiError('Choose one.', 'http', 409, 'APPLICATION_CHOICE_REQUIRED', {
        candidates: [
          { id: APP_ID, companyName: 'Northwind Robotics', jobTitle: 'Platform Engineer' },
          {
            id: '44444444-4444-4444-8444-444444444444',
            companyName: 'Northwind Robotics',
            jobTitle: null,
          },
        ],
      }),
    );
    show();
    const cells = await row('Interview: first round availability');
    fireEvent.click(cells.getByRole('button', { name: 'Choose application' }));
    await cells.findByRole('combobox', { name: 'Choose an application' });
    expect(cells.getByRole('button', { name: 'Use this application' })).toBeDisabled();
    fireEvent.click(cells.getByRole('button', { name: 'Open Choose an application' }));
    expect(await screen.findAllByRole('option')).toHaveLength(2);

    vi.mocked(api.post).mockResolvedValue({});
    pressOption(screen.getByRole('option', { name: /Platform Engineer/ }));
    fireEvent.click(cells.getByRole('button', { name: 'Use this application' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith('/api/conversations/thread-1/application', {
        applicationId: APP_ID,
      }),
    );
  });

  it('keeps the filters in the URL and sends them to the list', async () => {
    show('/mails?offset=20');
    await row('Interview: first round availability');
    await chooseOption(screen.getByRole('combobox', { name: 'Sort' }), 'Needs action first');
    const filters = within(await openFilters());
    await chooseOption(filters.getByRole('combobox', { name: 'Action' }), 'Needs action');
    await chooseOption(filters.getByRole('combobox', { name: 'Type' }), 'Update');
    await chooseOption(
      filters.getByRole('combobox', { name: 'Application' }),
      'No application yet',
    );
    fireEvent.click(filters.getByLabelText('New only'));
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'north' } });
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        request: 'open',
        category: 'FOLLOW_UP',
        application: 'none',
        sort: 'attention',
        unseen: true,
        q: 'north',
      }),
    );
    await waitFor(() => {
      const query = new URLSearchParams(listCalls().slice(-1)[0].split('?')[1]);
      expect(Object.fromEntries(query)).toEqual({
        limit: '20',
        offset: '0',
        request: 'open',
        category: 'FOLLOW_UP',
        application: 'none',
        sort: 'attention',
        unseen: 'true',
        q: 'north',
      });
    });
  });

  it('lists newest first, and says how many mails need the user, counted by the server', async () => {
    summary = { needsAction: 4, pastDue: 2, missed: 0 };
    show();
    await row('Interview: first round availability');
    // The list asks for newest first; the tab count asks for the whole list, unsorted.
    expect(
      listCalls().some((call) => new URLSearchParams(call.split('?')[1]).get('sort') === 'newest'),
    ).toBe(true);
    expect(get).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/conversations\/summary\?timeZone=/),
      expect.anything(),
    );
    const sentence = (await screen.findByRole('button', { name: '4 mails need you' }))
      .parentElement!;
    expect(sentence).toHaveTextContent(
      '4 mails need you, 2 are past due. Everything else is up to date.',
    );
    fireEvent.click(screen.getByRole('button', { name: '4 mails need you' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ request: 'open' }));
    expect(screen.getByRole('button', { name: '4 mails need you' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    cleanup();

    summary = { needsAction: 0, pastDue: 0, missed: 0 };
    show();
    expect(
      await screen.findByText('Nothing needs you right now. Everything is up to date.'),
    ).toBeInTheDocument();
  });

  it('counts missed mails apart, and "2 missed" turns the Missed filter on and off', async () => {
    summary = { needsAction: 1, pastDue: 0, missed: 2 };
    show();
    const missed = await screen.findByRole('button', { name: '2 missed' });
    expect(missed.parentElement).toHaveTextContent(
      '1 mail needs you. 2 missed. Everything else is up to date.',
    );
    fireEvent.click(missed);
    await waitFor(() => expect(router.state.location.search).toEqual({ request: 'missed' }));
    await waitFor(() =>
      expect(
        listCalls().some(
          (call) => new URLSearchParams(call.split('?')[1]).get('request') === 'missed',
        ),
      ).toBe(true),
    );
    expect(screen.getByRole('button', { name: '2 missed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/^They left Needs action by themselves\./)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Remove filter:? Action: Missed$/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2 missed' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    cleanup();

    summary = { needsAction: 0, pastDue: 0, missed: 1 };
    show();
    const one = await screen.findByRole('button', { name: '1 missed' });
    expect(one.parentElement).toHaveTextContent(
      'Nothing needs you right now. 1 missed. Everything else is up to date.',
    );
  });

  it('shows a missed mail dim, with why, and puts it back with "Still open"', async () => {
    const conversation = makeConversation();
    const missedMail: Conversation = {
      ...conversation,
      request: {
        ...conversation.request!,
        askKind: 'OUTSIDE_MAIL',
        deadline: '2026-11-17T00:00:00.000Z',
        deadlinePrecision: 'DATE',
        missed: { reason: 'DEADLINE_PASSED', since: '2026-11-19T00:00:00.000Z' },
      },
    };
    conversations = [missedMail];
    vi.mocked(api.patch).mockResolvedValue(missedMail);
    show('/mails?request=missed');
    const cells = await row('Interview: first round availability');
    // The year shows once it is no longer this year.
    const line = cells.getByText(/^Missed · Send your available dates · was due Nov 17(, 2026)?$/);
    // Grey, never the red of a past due step; the words around it are dim.
    expect(line.closest('p')).toHaveClass('text-text-tertiary');
    expect(line.closest('.opacity-55')).not.toBeNull();
    expect(cells.queryByText(/Past due/)).not.toBeInTheDocument();
    expect(await openRowMenu(cells)).toEqual(['Still open', 'I did this', 'Open in Gmail']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Still open' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/api/conversations/thread-1/request', {
        emailId: '11111111-1111-4111-8111-111111111111',
        state: 'OPEN',
      }),
    );
    // Nothing sets a request back to missed, so this toast has no Undo.
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('Still open: Send your available dates', {
        undo: undefined,
      }),
    );
  });

  it('says so when there are no job mails yet, and when nothing matches', async () => {
    conversations = [];
    show();
    expect(await screen.findByText('No job mails yet')).toBeInTheDocument();
    fireEvent.click(within(await openFilters()).getByLabelText('New only'));
    expect(await screen.findByText('No job mails match these filters')).toBeInTheDocument();
  });
});

describe('Gmail tab', () => {
  it('lists the inbox read live and opens job mails with their job view', async () => {
    inbox[''] = {
      items: [
        thread({ unread: true }),
        thread({
          threadId: 'thread-1',
          subject: 'Take-home assignment',
          from: 'Hiring Team <jobs@globex.example>',
          messageCount: 2,
          conversationKey: 'thread-1',
        }),
      ],
      nextPageToken: null,
    };
    show('/mails?tab=gmail');
    // The whole row opens the mail; its link is the subject.
    const plain = await screen.findByRole('link', { name: /Security alert/ });
    expect(plain).toHaveAttribute('href', '/mails/gmail/gmail-1');
    const plainRow = plain.closest('[role="row"]')!;
    expect(plainRow).toHaveTextContent("If this wasn't you");
    expect(plainRow).not.toHaveTextContent('Job mail');
    const job = screen.getByRole('link', { name: /Take-home assignment/ });
    expect(job).toHaveAttribute('href', '/mails/thread-1');
    const jobRow = job.closest('[role="row"]')!;
    expect(jobRow).toHaveTextContent('Hiring Team 2');
    expect(jobRow).toHaveTextContent('Job mail');
    expect(screen.getByText('you@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Nothing shown here is stored/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Search')).not.toBeInTheDocument();
  });

  it('pages Older and Newer with Gmail tokens', async () => {
    inbox[''] = { items: [thread()], nextPageToken: 'page-2' };
    inbox['page-2'] = {
      items: [thread({ threadId: 'gmail-2', subject: 'Your October bill' })],
      nextPageToken: null,
    };
    show('/mails?tab=gmail');
    await screen.findByRole('link', { name: /Security alert/ });
    expect(screen.getByRole('button', { name: 'Newer' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Older' }));
    expect(await screen.findByRole('link', { name: /Your October bill/ })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      '/api/mailbox/threads?pageToken=page-2',
      expect.anything(),
      expect.any(Number),
    );
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Newer' }));
    expect(await screen.findByRole('link', { name: /Security alert/ })).toBeInTheDocument();
  });

  it('sends the user to Gmail Sync when Gmail is not connected, and offers a retry when Gmail is down', async () => {
    const failure = vi.fn<() => ApiError>(
      () =>
        new ApiError('Connect Gmail to read your mail here.', 'http', 409, 'GMAIL_NOT_CONNECTED'),
    );
    get.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/mailbox/threads')) throw failure();
      return page(conversations);
    });
    show('/mails?tab=gmail');
    expect(await screen.findByText('Connect Gmail to read your mail here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Gmail Sync' })).toHaveAttribute('href', '/gmail');
    cleanup();

    failure.mockReturnValue(
      new ApiError(
        'Gmail could not be read right now. Try again.',
        'http',
        502,
        'GMAIL_UNAVAILABLE',
      ),
    );
    show('/mails?tab=gmail');
    expect(await screen.findByText(/Gmail could not be read right now/)).toBeInTheDocument();
    failure.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(failure).toHaveBeenCalled());
  });
});

describe('career contacts and the "Link to" offer (owner, 17 Nov 2026)', () => {
  const POOLIT = { id: APP_ID, companyName: 'POOLit', jobTitle: 'Front-end Developer' };

  it('shows a career contact with its type and no way to create an application', async () => {
    conversations = [
      makeConversation({
        subject: 'Listing NorthList Apply on Agensi',
        sender: 'Joeri Brons <joeri@agensi.example>',
        category: 'CAREER_CONTACT',
        company: 'Agensi',
        role: null,
      }),
    ];
    show();
    const cells = await row('Listing NorthList Apply on Agensi');
    expect(cells.getByText('Agensi')).toHaveClass('font-medium', 'text-text-primary');
    expect(cells.getByText('Career contact')).toBeInTheDocument();
    expect(cells.getByText('No application needed')).toBeInTheDocument();
    expect(cells.queryByText('Not linked')).not.toBeInTheDocument();
    expect(cells.queryByRole('button', { name: 'Create application' })).not.toBeInTheDocument();
    // The next step works as for any job mail.
    expect(cells.getByText(/Send your available dates/)).toBeInTheDocument();
  });

  it('offers the type as a filter', async () => {
    show();
    await row('Interview: first round availability');
    const filters = within(await openFilters());
    await chooseOption(filters.getByRole('combobox', { name: 'Type' }), 'Career contact');
    await waitFor(() =>
      expect(listCalls().some((path) => path.includes('category=CAREER_CONTACT'))).toBe(true),
    );
  });

  it('links to the company’s application in one click, instead of creating one', async () => {
    conversations = [makeConversation({ sameCompanyApplications: [POOLIT] })];
    show();
    const cells = await row('Interview: first round availability');
    expect(cells.queryByRole('button', { name: 'Create application' })).not.toBeInTheDocument();
    vi.mocked(api.post).mockResolvedValue({});
    fireEvent.click(cells.getByRole('button', { name: 'Link to POOLit · Front-end Developer' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/conversations/thread-1/application', {
        applicationId: APP_ID,
      }),
    );
  });

  it('lets the user choose when the company has several applications', async () => {
    const second = { ...POOLIT, id: '44444444-4444-4444-8444-444444444444', jobTitle: 'Designer' };
    conversations = [makeConversation({ sameCompanyApplications: [POOLIT, second] })];
    show();
    const cells = await row('Interview: first round availability');
    fireEvent.click(cells.getByRole('button', { name: 'Link to POOLit' }));
    expect(await cells.findByText('Choose an application')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});
