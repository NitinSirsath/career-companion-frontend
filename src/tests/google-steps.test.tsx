// @vitest-environment jsdom
/**
 * The steps before Google's Gmail screen (owner, 18 Dec 2026): every button that leaves for it
 * first says why Google warns and what to tap, with "Join the core list"; and the Admin page
 * lists who joined.
 */
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminCoreMember, CoreMembership } from '../contracts/coreList';
import type { GmailStatusResponse } from '../contracts/gmail';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: {
    get: vi.fn(),
    post: vi.fn(),
    getGmailStatus: vi.fn(),
    getAIReading: vi.fn(),
    getAISettings: vi.fn(),
  },
}));
vi.mock('../components/ui/toast', () => ({ showToast: vi.fn() }));

import { api } from '../api/client';
import { useSandboxMailbox } from '../api/appMode';
import {
  AdminCoreList,
  CORE_MEMBERS_SHOWN,
  PhoneCoreList,
} from '../components/admin/AdminCoreList';
import { NoGmailYet } from '../components/dashboard/StartStates';
import { GmailConnection } from '../components/gmail/GmailConnection';
import { PhoneConnect } from '../components/gmail/PhoneGmailSync';
import { MailReplyBox } from '../components/mails/MailReplyBox';
import { showToast } from '../components/ui/toast';
import { CORE_LIST, coreListReach, GOOGLE_STEPS, showsGoogleWarning } from '../lib/googleWarning';
import { resetOnboardingForTests } from '../lib/onboarding';
import { routeTree } from '../routeTree.gen';
import { makeAISettings } from './fixtures';
import { renderPart } from './render';

const NOT_CONNECTED: GmailStatusResponse = {
  connected: false,
  gmailEmail: null,
  status: 'NOT_CONNECTED',
  syncStatus: 'IDLE',
  lastSyncedAt: null,
};
/** An older connection: Gmail may be read, but Google was never asked for sending. */
const READ_ONLY: GmailStatusResponse = {
  connected: true,
  gmailEmail: 'you@gmail.com',
  status: 'CONNECTED',
  syncStatus: 'IDLE',
  lastSyncedAt: null,
  canSend: false,
};
const EMAIL = 'u@example.com';
const JOINED = '2026-12-18T09:00:00.000Z';

/** What the backend answers: its mode, and whether the signed-in user is a test account. */
function answers(mode: 'dev' | 'prod', testAccount: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/app-mode') return new Response(JSON.stringify({ mode }));
      if (String(input) === '/api/auth/me')
        return new Response(JSON.stringify({ id: 'u', email: EMAIL, testAccount }));
      return new Response('{}', { status: 404 });
    }),
  );
}

let membership: CoreMembership;
let members: AdminCoreMember[] | Error;
const assign = vi.fn();
const queries = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** The first run, opened at one of its steps. */
function showFirstRun(step: 'gmail' | 'done') {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/welcome'] }),
    context: { user: { id: 'u', email: EMAIL, name: 'U', onboarding: { step } } },
  });
  render(
    <QueryClientProvider client={queries()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function GmailStrip() {
  const sandbox = useSandboxMailbox();
  return (
    <GmailConnection status={NOT_CONNECTED} loading={false} failed={false} devMode={sandbox} />
  );
}

function PhoneStrip() {
  const sandbox = useSandboxMailbox();
  return <PhoneConnect status={NOT_CONNECTED} devMode={sandbox} />;
}

const replyBox = (
  <MailReplyBox
    threadId="thread-1"
    subject="Interview"
    replyTo="Priya Nair <priya@example.com>"
    replyCc={[]}
    onCheck={() => undefined}
  />
);

/** Every place with a button that leaves for Google's Gmail screen, and where that button goes. */
const PLACES = [
  {
    name: 'the first run, Connect Gmail',
    button: /^Connect (Gmail|sandbox mailbox)$/,
    goes: '/api/gmail/connect?returnTo=%2Fwelcome',
    show: () => showFirstRun('gmail'),
  },
  {
    name: 'the first run, Done',
    button: /^Connect (Gmail|sandbox mailbox) now$/,
    goes: '/api/gmail/connect?returnTo=%2Fwelcome',
    show: () => showFirstRun('done'),
  },
  {
    name: 'the Dashboard before Gmail',
    button: /^Connect (Gmail|sandbox mailbox)$/,
    goes: '/api/gmail/connect',
    show: () => renderPart(<NoGmailYet status={null} />, queries()),
  },
  {
    name: 'the Gmail sync page',
    button: /^Connect (Gmail|sandbox mailbox)$/,
    goes: '/api/gmail/connect',
    show: () => renderPart(<GmailStrip />, queries()),
  },
  {
    name: 'the Gmail sync page on phones',
    button: /^Connect (Gmail|sandbox mailbox)$/,
    goes: '/api/gmail/connect',
    show: () => renderPart(<PhoneStrip />, queries()),
  },
  {
    name: 'Allow sending under a mail',
    button: /^Allow sending$/,
    goes: '/api/gmail/connect?returnTo=%2F',
    show: () => renderPart(replyBox, queries()),
  },
];

/** Where the page went: by `location.href`, or by `location.assign`. */
const wentTo = () =>
  window.location.href || (assign.mock.calls[assign.mock.calls.length - 1]?.[0] as string);

/** Waits until the backend has said its mode and who is signed in: only then is Google known. */
const backendAnswered = () =>
  waitFor(() => {
    expect(fetch).toHaveBeenCalledWith('/api/app-mode', expect.anything());
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.anything());
  });

const whyDialog = () => screen.findByRole('dialog', { name: GOOGLE_STEPS.why.title });
const tapsDialog = () => screen.findByRole('dialog', { name: GOOGLE_STEPS.taps.title });

async function openSteps(button: RegExp = /^Connect Gmail$/) {
  await backendAnswered();
  // The answers are in the page a moment after the requests went out.
  await waitFor(async () => {
    fireEvent.click(await screen.findByRole('button', { name: button }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  return within(await whyDialog());
}

beforeEach(() => {
  answers('prod', false);
  membership = { member: false, since: null };
  members = [];
  assign.mockReset();
  vi.stubGlobal('location', { href: '', assign });
  sessionStorage.clear();
  vi.mocked(api.getGmailStatus).mockResolvedValue(NOT_CONNECTED);
  // No free AI here, so Connect Gmail goes to Google's plain address.
  vi.mocked(api.getAISettings).mockResolvedValue(
    makeAISettings({ offeredProviders: ['openrouter'] }),
  );
  vi.mocked(api.getAIReading).mockRejectedValue(new Error('not in this test'));
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === '/api/alerts/key') return { available: false };
    if (path === '/api/core-list') return membership;
    if (path === '/api/admin/core-list') {
      if (members instanceof Error) throw members;
      return { members };
    }
    throw new Error(`unexpected GET ${path}`);
  });
  vi.mocked(api.post).mockImplementation(async (path: string, body?: unknown) => {
    if (path !== '/api/core-list') throw new Error(`unexpected POST ${path}`);
    const join = (body as { member: boolean }).member;
    membership = { member: join, since: join ? JOINED : null };
    return membership;
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  resetOnboardingForTests();
});

describe('where the steps before Google show', () => {
  it('is only where Gmail is really Google: prod mode and no test account, both known', () => {
    expect(showsGoogleWarning('prod', false)).toBe(true);
    expect(showsGoogleWarning('prod', true)).toBe(false);
    expect(showsGoogleWarning('dev', false)).toBe(false);
    expect(showsGoogleWarning(undefined, false)).toBe(false);
    expect(showsGoogleWarning('prod', undefined)).toBe(false);
  });
});

describe.each(PLACES)('the steps before Google at $name', ({ name, button, goes, show }) => {
  const sends = name === 'Allow sending under a mail';
  beforeEach(() => {
    if (sends) vi.mocked(api.getGmailStatus).mockResolvedValue(READ_ONLY);
  });

  it('opens on the click, says why and what to tap, and only then leaves for Google', async () => {
    show();
    const why = await openSteps(button);
    expect(wentTo()).toBeFalsy();
    expect(why.getByText('Step 1 of 2')).toBeInTheDocument();
    expect(why.getByText(/The lab charges more than \$700 for it/)).toBeInTheDocument();
    expect(why.getByText(/I will buy the check/)).toBeInTheDocument();
    expect(why.getByRole('region', { name: CORE_LIST.title })).toBeInTheDocument();

    fireEvent.click(why.getByRole('button', { name: 'Next' }));
    const taps = within(await tapsDialog());
    expect(taps.getByText('Step 2 of 2')).toBeInTheDocument();
    const list = within(taps.getByRole('list')).getAllByRole('listitem');
    expect(list.map((item) => item.textContent)).toEqual([
      '1Tap Advanced, at the bottom left.',
      '2Tap “Go to NorthList (unsafe)”.',
    ]);
    expect(wentTo()).toBeFalsy();

    fireEvent.click(taps.getByRole('button', { name: 'Continue to Google' }));
    expect(wentTo()).toBe(goes);
    expect(taps.getByRole('button', { name: 'Continue to Google' })).toBeDisabled();
  });

  it.each([
    ['in dev mode', 'dev', false],
    ['for a test account', 'prod', true],
  ] as const)(
    'goes straight on %s: the mail sandbox has no Google screen',
    async (_, mode, test) => {
      answers(mode, test);
      show();
      await backendAnswered();
      // The sandbox's own words show that both answers are in the page.
      if (sends) await screen.findByRole('link', { name: 'Open in the mail sandbox' });
      else await screen.findByRole('button', { name: /sandbox mailbox/ });
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(wentTo()).toBe(goes);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );
});

describe('the steps before Google', () => {
  it('go back a step, and closing them leaves nothing behind', async () => {
    renderPart(<GmailStrip />, queries());
    fireEvent.click((await openSteps()).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(await tapsDialog()).getByRole('button', { name: 'Back' }));
    const why = within(await whyDialog());
    fireEvent.click(why.getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(wentTo()).toBeFalsy();
    // Opened again, they start at the first step.
    expect((await openSteps()).getByText('Step 1 of 2')).toBeInTheDocument();
  });
});

describe('Join the core list', () => {
  it('says where the owner would write, with or without the address, before and after', () => {
    expect(coreListReach(EMAIL, false)).toBe('I would write to you at u@example.com myself.');
    expect(coreListReach(EMAIL, true)).toBe('I will write to you at u@example.com myself.');
    expect(coreListReach(undefined, false)).toBe('I would write to you myself.');
  });

  it('joins with one button, says so, and can be left again', async () => {
    renderPart(<GmailStrip />, queries());
    const card = within((await openSteps()).getByRole('region', { name: CORE_LIST.title }));
    expect(card.getByText(/Core members come first/)).toHaveTextContent(
      'I would write to you at u@example.com myself.',
    );
    const join = card.getByRole('button', { name: 'Join the core list' });
    await waitFor(() => expect(join).toBeEnabled());
    fireEvent.click(join);
    expect(await card.findByText('You are on the core list.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/api/core-list', { member: true });
    expect(card.getByText(/Core members come first/)).toHaveTextContent(
      'I will write to you at u@example.com myself.',
    );

    fireEvent.click(card.getByRole('button', { name: 'Leave' }));
    expect(await card.findByRole('button', { name: 'Join the core list' })).toBeInTheDocument();
    expect(api.post).toHaveBeenLastCalledWith('/api/core-list', { member: false });
  });

  it('shows a member as joined from the start', async () => {
    membership = { member: true, since: JOINED };
    renderPart(<GmailStrip />, queries());
    const card = within((await openSteps()).getByRole('region', { name: CORE_LIST.title }));
    expect(await card.findByText('You are on the core list.')).toBeInTheDocument();
    expect(card.queryByRole('button', { name: 'Join the core list' })).not.toBeInTheDocument();
  });

  it('says so when joining did not work, and stays ready to try again', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('down'));
    renderPart(<GmailStrip />, queries());
    const card = within((await openSteps()).getByRole('region', { name: CORE_LIST.title }));
    const join = card.getByRole('button', { name: 'Join the core list' });
    await waitFor(() => expect(join).toBeEnabled());
    fireEvent.click(join);
    expect(await card.findByRole('alert')).toHaveTextContent('That did not work. Try again.');
    expect(card.getByRole('button', { name: 'Join the core list' })).toBeEnabled();
  });
});

const member = (n: number, overrides: Partial<AdminCoreMember> = {}): AdminCoreMember => ({
  email: `member${n}@example.com`,
  name: `Member ${n}`,
  joinedAt: new Date(Date.UTC(2026, 11, 18, 12) - n * 86_400_000).toISOString(),
  ...overrides,
});

function showAdmin(node: React.ReactNode) {
  return render(<QueryClientProvider client={queries()}>{node}</QueryClientProvider>);
}

describe('the core list on the Admin page', () => {
  it('lists who joined, newest first as the server sends them, with name and day', async () => {
    members = [member(0), member(1, { name: null })];
    showAdmin(<AdminCoreList />);
    const section = within(await screen.findByRole('region', { name: /Core list/ }));
    expect(await section.findByText('member0@example.com')).toBeInTheDocument();
    expect(section.getByRole('heading', { name: /Core list/ })).toHaveTextContent('Core list· 2');
    const rows = section.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'member0@example.comMember 0Dec 18',
      'member1@example.comDec 17',
    ]);
    expect(api.get).toHaveBeenCalledWith('/api/admin/core-list', expect.anything());
  });

  it('copies every address, one per line, also those not shown yet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    members = Array.from({ length: CORE_MEMBERS_SHOWN + 2 }, (_, n) => member(n));
    showAdmin(<AdminCoreList />);
    const section = within(await screen.findByRole('region', { name: /Core list/ }));
    await section.findByText('member0@example.com');
    expect(section.getAllByRole('listitem')).toHaveLength(CORE_MEMBERS_SHOWN + 1);
    fireEvent.click(section.getByRole('button', { name: 'Copy emails' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Copied 12 emails'));
    expect(writeText).toHaveBeenCalledWith(
      (members as AdminCoreMember[]).map((m) => m.email).join('\n'),
    );
    fireEvent.click(section.getByRole('button', { name: 'Show all 12' }));
    expect(section.getAllByRole('listitem')).toHaveLength(CORE_MEMBERS_SHOWN + 2);
  });

  it('says so while nobody joined, and when the list did not load', async () => {
    const view = showAdmin(<AdminCoreList />);
    expect(await screen.findByText(/Nobody yet\. Users join in the steps/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy emails' })).not.toBeInTheDocument();
    view.unmount();

    members = new Error('down');
    showAdmin(<AdminCoreList />);
    expect(await screen.findByText(/Could not load the core list\./)).toBeInTheDocument();
    members = [member(0)];
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('member0@example.com')).toBeInTheDocument();
  });

  it('shows the same list as plain rows on phones', async () => {
    members = [member(0), member(1)];
    showAdmin(<PhoneCoreList />);
    const section = within(await screen.findByRole('region', { name: 'Core list · 2' }));
    expect(section.getByText('member1@example.com')).toBeInTheDocument();
    expect(section.getByText('Member 1')).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Copy emails' })).toBeInTheDocument();
  });
});
