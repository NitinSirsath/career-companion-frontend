import { useEffect } from 'react';
import { checkThisDevice } from '../../lib/alerts';

/**
 * Checks this device's alerts once each time the app opens for a signed-in user who is not
 * suspended (owner, 1 Dec 2026): someone else's push address is dropped, and alerts that are done
 * are closed. Draws nothing.
 */
export function AlertsCheck({ userId }: { userId: string }) {
  useEffect(() => void checkThisDevice(userId), [userId]);
  return null;
}
