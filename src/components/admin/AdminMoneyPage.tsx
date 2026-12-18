import { Navigate } from '@tanstack/react-router';

/**
 * Admin › Free AI was its own page on phones. Since the Admin page has tabs (owner, 18 Dec 2026)
 * the free AI is on its Overview tab on every screen, so an old link lands there.
 */
export function AdminMoneyRoute() {
  return <Navigate to="/admin" replace />;
}
