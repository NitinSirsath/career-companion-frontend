// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';

vi.mock('../api/alerts', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  const getAlertKey = vi.fn();
  return {
    getAlertKey,
    turnOnAlerts: vi.fn(),
    turnOffAlerts: vi.fn(),
    checkAlertDevice: vi.fn(),
    useAlertKey: () => useQuery({ queryKey: ['alerts', 'key'], queryFn: () => getAlertKey() }),
  };
});
vi.mock('../api/conversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/conversations')>()),
  getConversation: vi.fn(),
}));
// The real browser parts, wrapped so a test can give one its own answer.
vi.mock('../lib/alerts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/alerts')>();
  return {
    ...real,
    alertState: vi.fn(real.alertState),
    turnOnHere: vi.fn(real.turnOnHere),
    turnOffHere: vi.fn(real.turnOffHere),
    dropThisDevice: vi.fn(real.dropThisDevice),
    checkThisDevice: vi.fn(real.checkThisDevice),
  };
});
vi.mock('../components/ui/toast', () => ({ showToast: vi.fn() }));

import { checkAlertDevice, getAlertKey, turnOffAlerts, turnOnAlerts } from '../api/alerts';
import { ApiError } from '../api/client';
import { getConversation } from '../api/conversations';
import { SuspendedPage } from '../components/admin/SuspendedPage';
import { AlertsSection } from '../components/auth/AlertsSection';
import { AlertsCheck } from '../components/startup/AlertsCheck';
import { logOutAndLeave } from '../components/layout/AccountMenu';
import { showToast } from '../components/ui/toast';
import type { Conversation } from '../contracts/conversation';
import {
  alertDone,
  alertState,
  checkThisDevice,
  closeAlerts,
  closeDoneAlerts,
  dropThisDevice,
  keyBytes,
  turnOffHere,
  turnOnHere,
  type AlertBrowser,
} from '../lib/alerts';
import { OFFLINE_CHANGE } from '../lib/offline';
import { alertDetail } from '../lib/settingsTab';
import { makeConversation } from './fixtures';

/** A real P-256 public key, as the server gives it (base64url, no padding). */
const KEY =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const OTHER_KEY =
  'BOtHeRkEyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/150.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari/604.1';
/** The signed-in user, and someone who used this browser before. */
const ME = 'user-me';
const SOMEONE_ELSE = 'user-else';
/** Where the browser remembers who turned alerts on here. */
const TURNED_ON = 'northlist-alerts-on';

/** A push address as the browser makes it. */
function subscription(key = KEY) {
  return {
    endpoint: ENDPOINT,
    options: { applicationServerKey: keyBytes(key).buffer },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256', auth: 'secret' } }),
    unsubscribe: vi.fn(async () => true),
  };
}

/** An alert shown on the device, with the tag the server gave it. */
function shownAlert(tag: string) {
  return { tag, close: vi.fn() };
}

/**
 * Stands in for the browser: the user agent, permission, the service worker with its push part
 * and the alerts it shows.
 */
function fakeBrowser({
  agent = CHROME,
  permission = 'default' as NotificationPermission,
  answer = 'granted' as NotificationPermission,
  installed = false,
  push = true,
  worker = true,
  existing = null as ReturnType<typeof subscription> | null,
  shown = [] as ReturnType<typeof shownAlert>[],
} = {}) {
  const made = subscription();
  const pushManager = {
    getSubscription: vi.fn(async () => existing),
    subscribe: vi.fn(async () => made),
  };
  const getNotifications = vi.fn(async (filter?: { tag?: string }) =>
    shown.filter((alert) => !filter?.tag || alert.tag === filter.tag),
  );
  const registration = { pushManager, getNotifications };
  const browser = {
    navigator: {
      userAgent: agent,
      maxTouchPoints: 0,
      standalone: installed,
      serviceWorker: { getRegistration: vi.fn(async () => (worker ? registration : undefined)) },
    },
    window: {
      matchMedia: () => ({ matches: installed }),
      Notification: { permission, requestPermission: vi.fn(async () => answer) },
      ...(push ? { PushManager: {} } : {}),
    },
  } as unknown as AlertBrowser;
  return { browser, pushManager, made, getNotifications };
}

beforeEach(() => {
  vi.mocked(turnOnAlerts).mockReset();
  vi.mocked(turnOffAlerts).mockReset();
  vi.mocked(checkAlertDevice).mockReset();
  vi.mocked(getConversation).mockReset();
  vi.mocked(showToast).mockClear();
  // Back to the real browser parts.
  vi.mocked(alertState).mockReset();
  vi.mocked(turnOnHere).mockReset();
  vi.mocked(turnOffHere).mockReset();
  vi.mocked(dropThisDevice).mockReset();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe('what the Account page shows for this device', () => {
  it('turns the server key into the bytes the browser wants', () => {
    expect(keyBytes(KEY)).toHaveLength(65);
    expect(keyBytes(KEY)[0]).toBe(4);
  });

  it('asks iPhone users to add the app to the Home Screen first', async () => {
    expect(await alertState(KEY, ME, fakeBrowser({ agent: IPHONE }).browser)).toBe(
      'home-screen-first',
    );
    expect(await alertState(KEY, ME, fakeBrowser({ agent: IPHONE, installed: true }).browser)).toBe(
      'off',
    );
  });

  it('knows a browser without alerts, a blocked one, and one without the service worker', async () => {
    expect(await alertState(KEY, ME, fakeBrowser({ push: false }).browser)).toBe('unsupported');
    expect(await alertState(KEY, ME, fakeBrowser({ permission: 'denied' }).browser)).toBe(
      'blocked',
    );
    expect(await alertState(KEY, ME, fakeBrowser({ worker: false }).browser)).toBe('unsupported');
  });

  it('is on only with permission and a push address made with the server key', async () => {
    const on = { permission: 'granted' as const, existing: subscription() };
    expect(await alertState(KEY, ME, fakeBrowser(on).browser)).toBe('on');
    const stale = { permission: 'granted' as const, existing: subscription(OTHER_KEY) };
    expect(await alertState(KEY, ME, fakeBrowser(stale).browser)).toBe('off');
    expect(await alertState(KEY, ME, fakeBrowser({ permission: 'granted' }).browser)).toBe('off');
  });

  it('is stopped when this user turned alerts on here and the browser lost the push address', async () => {
    const lost = fakeBrowser({ permission: 'granted' }).browser;
    localStorage.setItem(TURNED_ON, ME);
    expect(await alertState(KEY, ME, lost)).toBe('stopped');
    // Someone else turned them on here: for this user they are simply off.
    expect(await alertState(KEY, SOMEONE_ELSE, lost)).toBe('off');
    // Not allowed (any more) is off, not stopped.
    expect(await alertState(KEY, ME, fakeBrowser().browser)).toBe('off');
  });
});

describe('turning alerts on and off', () => {
  it('asks, makes the push address with the server key, and saves it on the server', async () => {
    vi.mocked(turnOnAlerts).mockResolvedValue({ on: true, firstAlertSent: true });
    const { browser, pushManager } = fakeBrowser();
    expect(await turnOnHere(KEY, ME, browser)).toEqual({ state: 'on', firstAlertSent: true });
    expect(browser.window.Notification.requestPermission).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(KEY),
    });
    expect(turnOnAlerts).toHaveBeenCalledWith({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256', auth: 'secret' },
    });
    expect(localStorage.getItem(TURNED_ON)).toBe(ME);
  });

  it('stops when the user says no, and saves nothing', async () => {
    const { browser, pushManager } = fakeBrowser({ answer: 'denied' });
    expect(await turnOnHere(KEY, ME, browser)).toEqual({ state: 'blocked' });
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(turnOnAlerts).not.toHaveBeenCalled();
  });

  it('drops a push address made with an old key, and one the server refused', async () => {
    const old = subscription(OTHER_KEY);
    const { browser, made } = fakeBrowser({ permission: 'granted', existing: old });
    vi.mocked(turnOnAlerts).mockRejectedValue(
      new ApiError('Gone', 'http', 409, 'ALERT_DEVICE_GONE'),
    );
    await expect(turnOnHere(KEY, ME, browser)).rejects.toThrow('Gone');
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(made.unsubscribe).toHaveBeenCalled();
    expect(localStorage.getItem(TURNED_ON)).toBeNull();
  });

  it('turns off on the server first, then in the browser', async () => {
    const existing = subscription();
    const { browser } = fakeBrowser({ permission: 'granted', existing });
    await turnOffHere(browser);
    expect(turnOffAlerts).toHaveBeenCalledWith({ endpoint: ENDPOINT });
    expect(existing.unsubscribe).toHaveBeenCalled();

    vi.mocked(turnOffAlerts).mockClear();
    await turnOffHere(fakeBrowser().browser);
    expect(turnOffAlerts).not.toHaveBeenCalled();
  });

  it('drops the push address and forgets who turned on, even when the server call fails', async () => {
    localStorage.setItem(TURNED_ON, ME);
    const existing = subscription();
    vi.mocked(turnOffAlerts).mockRejectedValue(new ApiError('Offline', 'network'));
    await expect(
      turnOffHere(fakeBrowser({ permission: 'granted', existing }).browser),
    ).rejects.toThrow('Offline');
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(localStorage.getItem(TURNED_ON)).toBeNull();

    // With no push address left, signing out still forgets who turned alerts on.
    localStorage.setItem(TURNED_ON, ME);
    await turnOffHere(fakeBrowser({ push: false }).browser);
    expect(localStorage.getItem(TURNED_ON)).toBeNull();
  });

  it('a suspended account drops the push address without asking the server', async () => {
    localStorage.setItem(TURNED_ON, ME);
    const existing = subscription();
    await dropThisDevice(fakeBrowser({ permission: 'granted', existing }).browser);
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(turnOffAlerts).not.toHaveBeenCalled();
    expect(checkAlertDevice).not.toHaveBeenCalled();
    expect(localStorage.getItem(TURNED_ON)).toBeNull();
  });
});

describe('checking this device when the app opens', () => {
  it("drops another user's push address, and the row then shows Off", async () => {
    // The last user here turned alerts on, and their session ended without Sign out.
    localStorage.setItem(TURNED_ON, SOMEONE_ELSE);
    const existing = subscription();
    const { browser } = fakeBrowser({ permission: 'granted', existing });
    vi.mocked(checkAlertDevice).mockResolvedValue({ state: 'other' });
    await checkThisDevice('user-a', browser);
    expect(checkAlertDevice).toHaveBeenCalledWith({ endpoint: ENDPOINT });
    expect(existing.unsubscribe).toHaveBeenCalled();
    // Left alone: it is the other user's, and tells them "stopped" when they come back.
    expect(localStorage.getItem(TURNED_ON)).toBe(SOMEONE_ELSE);
    expect(await alertState(KEY, 'user-a', fakeBrowser({ permission: 'granted' }).browser)).toBe(
      'off',
    );
  });

  it('drops an address the server does not know, and this user then sees Stopped', async () => {
    localStorage.setItem(TURNED_ON, 'user-b');
    const existing = subscription();
    vi.mocked(checkAlertDevice).mockResolvedValue({ state: 'unknown' });
    await checkThisDevice('user-b', fakeBrowser({ permission: 'granted', existing }).browser);
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(await alertState(KEY, 'user-b', fakeBrowser({ permission: 'granted' }).browser)).toBe(
      'stopped',
    );
  });

  it("keeps this user's own address, and asks only once while the app is open", async () => {
    const existing = subscription();
    const { browser } = fakeBrowser({ permission: 'granted', existing });
    vi.mocked(checkAlertDevice).mockResolvedValue({ state: 'mine' });
    await checkThisDevice('user-c', browser);
    await checkThisDevice('user-c', browser);
    expect(checkAlertDevice).toHaveBeenCalledTimes(1);
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it('remembers who has alerts on here, so alerts turned on before then can show Stopped', async () => {
    vi.mocked(checkAlertDevice).mockResolvedValue({ state: 'mine' });
    const granted = { permission: 'granted' as const, existing: subscription() };
    await checkThisDevice('user-i', fakeBrowser(granted).browser);
    expect(localStorage.getItem(TURNED_ON)).toBe('user-i');

    // Without permission the address is no use: nothing is remembered.
    localStorage.clear();
    await checkThisDevice('user-j', fakeBrowser({ existing: subscription() }).browser);
    expect(localStorage.getItem(TURNED_ON)).toBeNull();
  });

  it('turning on asks the browser at once, then waits for the start check before subscribing', async () => {
    let answer: (value: { state: 'unknown' }) => void = () => undefined;
    vi.mocked(checkAlertDevice).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.mocked(turnOnAlerts).mockResolvedValue({ on: true, firstAlertSent: true });
    const old = subscription();
    const { browser, pushManager } = fakeBrowser({ permission: 'granted', existing: old });
    const checked = checkThisDevice('user-k', browser);
    const turnedOn = turnOnHere(KEY, 'user-k', browser);
    expect(browser.window.Notification.requestPermission).toHaveBeenCalled();
    // Everything else that could run has run: no new address while the check waits.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pushManager.subscribe).not.toHaveBeenCalled();

    // The old address is dropped first; the new one is made after, and stays.
    answer({ state: 'unknown' });
    await checked;
    expect(await turnedOn).toEqual({ state: 'on', firstAlertSent: true });
    expect(old.unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(
      pushManager.subscribe.mock.invocationCallOrder[0],
    );
    expect(localStorage.getItem(TURNED_ON)).toBe('user-k');
  });

  it('the state shown waits for the start check, so a dropped address never shows as on', async () => {
    let answer: (value: { state: 'unknown' }) => void = () => undefined;
    vi.mocked(checkAlertDevice).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    localStorage.setItem(TURNED_ON, 'user-l');
    const old = subscription();
    const { browser, pushManager } = fakeBrowser({ permission: 'granted', existing: old });
    // As in a browser: once dropped, the address is gone.
    old.unsubscribe.mockImplementation(async () => {
      pushManager.getSubscription.mockResolvedValue(null);
      return true;
    });
    const checked = checkThisDevice('user-l', browser);
    const state = alertState(KEY, 'user-l', browser);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(old.unsubscribe).not.toHaveBeenCalled();

    answer({ state: 'unknown' });
    await checked;
    expect(await state).toBe('stopped');
  });

  it('never throws, and changes nothing without an answer', async () => {
    const existing = subscription();
    vi.mocked(checkAlertDevice).mockRejectedValue(new ApiError('Offline', 'network'));
    await expect(
      checkThisDevice('user-d', fakeBrowser({ permission: 'granted', existing }).browser),
    ).resolves.toBeUndefined();
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it('asks nothing without a push service, a service worker or a push address', async () => {
    await checkThisDevice('user-e', fakeBrowser({ push: false }).browser);
    await checkThisDevice('user-f', fakeBrowser({ worker: false }).browser);
    await checkThisDevice('user-g', fakeBrowser({ permission: 'granted' }).browser);
    expect(checkAlertDevice).not.toHaveBeenCalled();
  });

  it('starts as the app opens for the signed-in user', () => {
    vi.mocked(checkThisDevice).mockResolvedValueOnce(undefined);
    render(<AlertsCheck userId={ME} />);
    expect(checkThisDevice).toHaveBeenCalledWith(ME);
  });

  it('then closes the shown alerts that are done', async () => {
    const done = shownAlert('mail-thread-1');
    const existing = subscription();
    vi.mocked(checkAlertDevice).mockResolvedValue({ state: 'mine' });
    vi.mocked(getConversation).mockResolvedValue({
      conversation: makeConversation({ request: null }),
    } as Awaited<ReturnType<typeof getConversation>>);
    await checkThisDevice(
      'user-h',
      fakeBrowser({ permission: 'granted', existing, shown: [done] }).browser,
    );
    expect(getConversation).toHaveBeenCalledWith('thread-1');
    expect(done.close).toHaveBeenCalled();
  });
});

describe('closing alerts that are done', () => {
  const request = makeConversation().request!;
  const detail = (conversation: Conversation) =>
    ({ conversation }) as Awaited<ReturnType<typeof getConversation>>;

  it('a mail alert is done once its request is no longer open, or missed', () => {
    expect(alertDone(makeConversation())).toBe(false);
    expect(alertDone({ request: null })).toBe(true);
    expect(alertDone({ request: { ...request, state: 'REPLIED' } })).toBe(true);
    expect(alertDone({ request: { ...request, state: 'DONE' } })).toBe(true);
    const missed = { reason: 'QUIET' as const, since: '2026-11-30T00:00:00.000Z' };
    expect(alertDone({ request: { ...request, missed } })).toBe(true);
  });

  it('closes mail alerts that are done or gone, and leaves the rest', async () => {
    const open = shownAlert('mail-open');
    const replied = shownAlert('mail-replied');
    const gone = shownAlert('mail-gone');
    const failed = shownAlert('mail-failed');
    const many = shownAlert('needs-action');
    vi.mocked(getConversation).mockImplementation(async (key: string) => {
      if (key === 'open') return detail(makeConversation());
      if (key === 'replied')
        return detail(makeConversation({ request: { ...request, state: 'REPLIED' } }));
      if (key === 'gone') throw new ApiError('Not found', 'http', 404, 'NOT_FOUND');
      throw new ApiError('Server error', 'http', 500);
    });
    const { browser } = fakeBrowser({ shown: [open, replied, gone, failed, many] });
    await closeDoneAlerts(browser);
    expect(replied.close).toHaveBeenCalled();
    expect(gone.close).toHaveBeenCalled();
    expect(open.close).not.toHaveBeenCalled();
    expect(failed.close).not.toHaveBeenCalled();
    // The "3 mails need you" alert is not about one mail: the Mails page closes it.
    expect(many.close).not.toHaveBeenCalled();
    expect(getConversation).toHaveBeenCalledTimes(4);
  });

  it('asks about 10 alerts at most', async () => {
    const shown = Array.from({ length: 12 }, (_, i) => shownAlert(`mail-${i}`));
    vi.mocked(getConversation).mockResolvedValue(detail(makeConversation({ request: null })));
    await closeDoneAlerts(fakeBrowser({ shown }).browser);
    expect(getConversation).toHaveBeenCalledTimes(10);
  });

  it('closes the alerts with one tag, as when their page opens', async () => {
    const mail = shownAlert('mail-thread-1');
    const other = shownAlert('mail-thread-2');
    const { browser, getNotifications } = fakeBrowser({ shown: [mail, other] });
    await closeAlerts('mail-thread-1', browser);
    expect(getNotifications).toHaveBeenCalledWith({ tag: 'mail-thread-1' });
    expect(mail.close).toHaveBeenCalled();
    expect(other.close).not.toHaveBeenCalled();
    // A browser without alerts has nothing to close.
    await expect(closeAlerts('needs-action', fakeBrowser({ push: false }).browser)).resolves.toBe(
      undefined,
    );
  });
});

describe('the Account page section', () => {
  function show() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AlertsSection userId={ME} />
      </QueryClientProvider>,
    );
  }

  it('is hidden while the server has no alert keys', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: false, publicKey: null });
    show();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText('Alerts on this device')).not.toBeInTheDocument();
  });

  it('says the browser cannot show alerts when it cannot', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    show();
    expect(await screen.findByText('Alerts on this device')).toBeInTheDocument();
    expect(screen.getByText('This browser cannot show alerts.')).toBeInTheDocument();
  });

  it('turning on offline says nothing was changed', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValue('off');
    show();
    const button = await screen.findByRole('button', { name: 'Turn on alerts' });
    onlineManager.setOnline(false);
    fireEvent.click(button);
    expect(showToast).toHaveBeenCalledWith(OFFLINE_CHANGE, { offline: true });
    expect(turnOnHere).not.toHaveBeenCalled();
  });

  it('turns on, says the first alert came, and offers to turn off', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValue('off');
    vi.mocked(turnOnHere).mockResolvedValue({ state: 'on', firstAlertSent: true });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }));
    expect(
      await screen.findByText(/On for this device\. You got a first alert to show it works\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeInTheDocument();
  });

  it('tells iPhone users the Home Screen taps, with Share under ⋯', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValue('home-screen-first');
    show();
    expect(
      await screen.findByText(
        'Tap ⋯, then Share, then Add to Home Screen. Keep “Open as Web App” on.',
      ),
    ).toBeInTheDocument();
  });

  it('says when alerts stopped by themselves, with the way to turn them on again', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValue('stopped');
    show();
    expect(await screen.findByText('Alerts stopped on this device.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on alerts' })).toBeInTheDocument();
  });

  it('shows Off after turning off, even when the server call failed', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValueOnce('on').mockResolvedValueOnce('off');
    vi.mocked(turnOffHere).mockRejectedValue(new ApiError('Offline', 'network'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('Off on this device.')).toBeInTheDocument();
    expect(screen.queryByText('Alerts could not be turned off. Try again.')).toBeNull();
  });

  it('says why it could not turn on', async () => {
    vi.mocked(getAlertKey).mockResolvedValue({ available: true, publicKey: KEY });
    vi.mocked(alertState).mockResolvedValue('off');
    vi.mocked(turnOnHere).mockRejectedValue(
      new ApiError('This device did not accept alerts. Try again.', 'http', 409),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }));
    expect(
      await screen.findByText('This device did not accept alerts. Try again.'),
    ).toBeInTheDocument();
  });
});

describe('the phone Settings row', () => {
  it('says alerts stopped under the switch, and a problem comes first', () => {
    expect(alertDetail('stopped', null)).toBe('Stopped. Turn on again.');
    expect(alertDetail('off', null)).toBeUndefined();
    expect(alertDetail('stopped', 'Alerts could not be turned on. Try again.')).toBe(
      'Alerts could not be turned on. Try again.',
    );
  });
});

describe('signing out', () => {
  it('turns alerts off on this device first', async () => {
    vi.mocked(turnOffHere).mockResolvedValue(undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}')),
    );
    const leave = vi.spyOn(window, 'location', 'get').mockReturnValue({ href: '' } as Location);
    await logOutAndLeave();
    expect(turnOffHere).toHaveBeenCalled();
    leave.mockRestore();
    vi.unstubAllGlobals();
  });

  it('a suspended account drops the push address first', async () => {
    vi.mocked(dropThisDevice).mockResolvedValue(undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}')),
    );
    const leave = vi.spyOn(window, 'location', 'get').mockReturnValue({ href: '' } as Location);
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <SuspendedPage
          suspension={{
            suspendedAt: '2026-11-30T10:00:00.000Z',
            reason: 'The login was shared.',
            request: null,
          }}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(dropThisDevice).toHaveBeenCalled();
    expect(turnOffAlerts).not.toHaveBeenCalled();
    leave.mockRestore();
    vi.unstubAllGlobals();
  });
});
