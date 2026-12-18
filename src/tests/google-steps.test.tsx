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