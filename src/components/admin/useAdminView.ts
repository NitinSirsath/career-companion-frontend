import { useCallback } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { AdminSearch } from '../../lib/adminTabs';

/**
 * Where the Admin page is: its tab, the accounts filter, the account open at the side and who a
 * message is for. All of it sits in the address, so Back from an account's page returns to the
 * same tab. `go` replaces the address: tabs are not steps to go back through.
 */
export function useAdminView() {
  const search = useSearch({ from: '/admin' });
  const navigate = useNavigate();
  const go = useCallback(
    (next: AdminSearch) =>
      void navigate({
        to: '/admin',
        // The first tab and the "All" filter are what a plain address means: keep it plain.
        search: {
          ...next,
          tab: next.tab === 'overview' ? undefined : next.tab,
          filter: next.filter === 'all' ? undefined : next.filter,
        },
        replace: true,
      }),
    [navigate],
  );
  return {
    tab: search.tab ?? 'overview',
    filter: search.filter ?? 'all',
    account: search.account,
    to: search.to,
    go,
  } as const;
}

export type AdminView = ReturnType<typeof useAdminView>;
