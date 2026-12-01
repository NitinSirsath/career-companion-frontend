/**
 * Push alerts on this device (owner, 30 Oct 2026): an alert when a mail needs the user. Each phone
 * or computer turns alerts on by itself, from the Account page. These are the browser's parts:
 * permission, the device's push address, the state to show, and closing alerts that are done.
 */
import { useEffect } from 'react';
import { checkAlertDevice, turnOffAlerts, turnOnAlerts } from '../api/alerts';
import { isApiError } from '../api/client';
import { getConversation } from '../api/conversations';
import type { Conversation } from '../contracts/conversation';

export type AlertState =
  /** The browser can show alerts, and they are off here. */
  | 'off'
  | 'on'
  /** This user turned alerts on here, and the browser has lost the push address: none come. */
  | 'stopped'
  /** The user told this browser not to show NorthList's alerts; only the browser can undo it. */
  | 'blocked'
  /** iPhone and iPad allow alerts only in the app added to the Home Screen. */
  | 'home-screen-first'
  /** This browser cannot show alerts at all. */
  | 'unsupported';

/** The browser parts used here, so tests can stand in for them. */
export interface AlertBrowser {
  navigator: Navigator;
  window: Window & typeof globalThis;
}

const browser = (): AlertBrowser => ({ navigator, window });

/** iPhone and iPad, including an iPad that names itself a Mac but has a touch screen. */
export function isAppleMobile({ navigator }: AlertBrowser) {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  );
}

/** Opened from the Home Screen (or as an installed app on a computer). */
export function isInstalledApp({ navigator, window }: AlertBrowser) {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

const canPush = ({ navigator, window }: AlertBrowser) =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The service worker that shows the alerts; none in local dev mode or a refusing browser. */
async function worker({ navigator }: AlertBrowser) {
  return (await navigator.serviceWorker.getRegistration('/')) ?? null;
}

/** This browser's push address, whichever key made it; null without one. */
async function pushAddress(b: AlertBrowser) {
  if (!canPush(b)) return null;
  const registration = await worker(b);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Who turned alerts on in this browser last (owner, 1 Dec 2026). It tells "stopped" from "off":
 * the browser can lose its push address without a word, and only this user should hear of it.
 */
const TURNED_ON_KEY = 'northlist-alerts-on';

function turnedOnBy(): string | null {
  try {
    return localStorage.getItem(TURNED_ON_KEY);
  } catch {
    return null;
  }
}

function rememberTurnedOn(userId: string | null) {
  try {
    if (userId) localStorage.setItem(TURNED_ON_KEY, userId);
    else localStorage.removeItem(TURNED_ON_KEY);
  } catch {
    // A browser that keeps nothing (private mode) shows Off instead of Stopped.
  }
}

/** The server key as the bytes the browser wants: it comes as base64url text. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + '='.repeat((4 - (key.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const text = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** Whether a push address was made with the server's current key. Unknown counts as yes. */
function madeWithKey(key: ArrayBuffer | null, publicKey: string) {
  if (!key) return true;
  const want = keyBytes(publicKey);
  const have = new Uint8Array(key);
  return have.length === want.length && have.every((byte, i) => byte === want[i]);
}

/** This device's push address, if it has one made with the server's current key. */
async function currentSubscription(registration: ServiceWorkerRegistration, publicKey: string) {
  const subscription = await registration.pushManager.getSubscription();
  return subscription && madeWithKey(subscription.options.applicationServerKey, publicKey)
    ? subscription
    : null;
}

/** What the Account page shows for this device, to the user `userId`. */
export async function alertState(
  publicKey: string,
  userId: string,
  b = browser(),
): Promise<AlertState> {
  if (isAppleMobile(b) && !isInstalledApp(b)) return 'home-screen-first';
  if (!canPush(b)) return 'unsupported';
  if (b.window.Notification.permission === 'denied') return 'blocked';
  // A page opened while the start check runs reads the address after it: the check may drop it.
  await deviceCheck.catch(() => undefined);
  const registration = await worker(b);
  if (!registration) return 'unsupported';
  if (b.window.Notification.permission !== 'granted') return 'off';
  if (await currentSubscription(registration, publicKey)) return 'on';
  return turnedOnBy() === userId ? 'stopped' : 'off';
}

export type TurnOnResult =
  { state: 'on'; firstAlertSent: boolean } | { state: 'blocked' | 'off' | 'unsupported' };

/**
 * The start check's question to the server, while it runs (see `checkThisDevice`). Turning on
 * waits for it: an answer about the old address must not drop the address just turned on.
 */
let deviceCheck: Promise<void> = Promise.resolve();

/**
 * Turns alerts on for `userId`: asks the browser (only after a tap), makes this device's push
 * address, and saves it on the server, which sends the first alert. A push address the server
 * refused is removed again, so the device and the server agree.
 */
export async function turnOnHere(
  publicKey: string,
  userId: string,
  b = browser(),
): Promise<TurnOnResult> {
  // Asked first, while the tap still counts: the browser asks only right after one.
  const permission = await b.window.Notification.requestPermission();
  if (permission === 'denied') return { state: 'blocked' };
  if (permission !== 'granted') return { state: 'off' };
  await deviceCheck.catch(() => undefined);
  const registration = await worker(b);
  if (!registration) return { state: 'unsupported' };
  const old = await registration.pushManager.getSubscription();
  if (old && !(await currentSubscription(registration, publicKey))) await old.unsubscribe();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  const { endpoint, keys } = subscription.toJSON();
  try {
    const answer = await turnOnAlerts({
      endpoint: endpoint ?? subscription.endpoint,
      keys: { p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' },
    });
    rememberTurnedOn(userId);
    return { state: 'on', firstAlertSent: answer.firstAlertSent };
  } catch (error) {
    await subscription.unsubscribe().catch(() => undefined);
    throw error;
  }
}

/**
 * Turns alerts off here, also on sign-out: the server forgets this device, then the browser drops
 * the address. The browser drops it even when the server call fails, so the device is off either
 * way: the server removes an address the push service no longer knows on its next send.
 */
export async function turnOffHere(b = browser()): Promise<void> {
  const subscription = await pushAddress(b).catch(() => null);
  try {
    if (subscription) await turnOffAlerts({ endpoint: subscription.endpoint });
  } finally {
    await subscription?.unsubscribe();
    rememberTurnedOn(null);
  }
}

/**
 * Drops this browser's push address without asking the server, for a suspended account's sign-out:
 * the server refuses its calls, and the next person here must get none of its alerts.
 */
export async function dropThisDevice(b = browser()): Promise<void> {
  const subscription = await pushAddress(b).catch(() => null);
  await subscription?.unsubscribe().catch(() => false);
  rememberTurnedOn(null);
}

/** The users this page load has checked the device for: once each time the app opens is enough. */
const checkedFor = new Set<string>();

/**
 * Once each time the app opens, for a signed-in user who is not suspended (owner, 1 Dec 2026):
 * asks the server whose device this push address is. An address that is not this user's (saved
 * for someone else, or not saved at all) is dropped, so this user never gets someone else's
 * alerts and the Account page shows what is true; this user's own address is remembered as
 * theirs. Then closes the shown alerts that are done. Never throws: without an answer nothing
 * changes.
 */
export async function checkThisDevice(userId: string, b = browser()): Promise<void> {
  if (checkedFor.has(userId) || !canPush(b)) return;
  checkedFor.add(userId);
  deviceCheck = askWhoseDevice(userId, b);
  await deviceCheck;
  await closeDoneAlerts(b);
}

async function askWhoseDevice(userId: string, b: AlertBrowser) {
  try {
    const subscription = await pushAddress(b);
    if (!subscription) return;
    const { state } = await checkAlertDevice({ endpoint: subscription.endpoint });
    if (state !== 'mine') await subscription.unsubscribe();
    // Also alerts turned on before the app remembered who did: a later loss shows as stopped.
    else if (b.window.Notification.permission === 'granted') rememberTurnedOn(userId);
  } catch {
    // No answer (offline, an older server): the address stays until the next start asks again.
  }
}

/** The tag of a mail's alert: the server tags each alert with its conversation's key. */
const MAIL_ALERT = 'mail-';
export const mailAlertTag = (key: string) => `${MAIL_ALERT}${key}`;
/** The tag of the one alert for 3 or more mails at once ("3 mails need you"). */
export const NEEDS_ACTION_ALERT = 'needs-action';
/** Each check asks the server about this many shown alerts at most. */
const MOST_ALERTS_CHECKED = 10;

/** A mail's alert is done once its request is no longer open, or has been missed. */
export function alertDone({ request }: Pick<Conversation, 'request'>): boolean {
  return request?.state !== 'OPEN' || request.missed !== null;
}

async function mailAlertDone(key: string) {
  try {
    return alertDone((await getConversation(key)).conversation);
  } catch (error) {
    // Not found: the conversation is gone, or the alert was left here by another user.
    return isApiError(error) && error.status === 404;
  }
}

/**
 * Closes the shown mail alerts whose step is done, say after a reply from the laptop, so a tap
 * never opens a step that is over. A failed check leaves the alert as it is.
 */
export async function closeDoneAlerts(b = browser()): Promise<void> {
  try {
    const registration = canPush(b) ? await worker(b) : null;
    if (!registration) return;
    const shown = (await registration.getNotifications())
      .filter((alert) => alert.tag.startsWith(MAIL_ALERT))
      .slice(0, MOST_ALERTS_CHECKED);
    await Promise.all(
      shown.map(async (alert) => {
        if (await mailAlertDone(alert.tag.slice(MAIL_ALERT.length))) alert.close();
      }),
    );
  } catch {
    // Closing is only tidying up: an alert left on the device is harmless.
  }
}

/** Closes the shown alerts with this tag: the user is looking at what they were about. */
export async function closeAlerts(tag: string, b = browser()): Promise<void> {
  try {
    const registration = canPush(b) ? await worker(b) : null;
    const shown = (await registration?.getNotifications({ tag })) ?? [];
    shown.forEach((alert) => alert.close());
  } catch {
    // Closing is only tidying up: an alert left on the device is harmless.
  }
}

/** Closes the alerts with this tag when the page opens. */
export function useCloseAlerts(tag: string) {
  useEffect(() => void closeAlerts(tag), [tag]);
}
