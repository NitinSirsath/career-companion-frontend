import { z } from 'zod';
import { ACCOUNT_FILTERS } from './adminAccounts';
import { count } from './admin';

// The Admin page's four tabs (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`) and what its address
// holds, so Back from an account and a "Show accounts" button land on the right tab.

export const ADMIN_TABS = ['overview', 'accounts', 'lists', 'messages'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export const adminSearchSchema = z.object({
  tab: z.enum(ADMIN_TABS).optional().catch(undefined),
  /** The Accounts tab's filter. */
  filter: z.enum(ACCOUNT_FILTERS).optional().catch(undefined),
  /** Laptops: the account open at the side. */
  account: z.string().optional().catch(undefined),
  /** The Messages tab: the account the message is for. */
  to: z.string().optional().catch(undefined),
});
export type AdminSearch = z.infer<typeof adminSearchSchema>;

/**
 * The tabs with their numbers: what needs a look (none when all is good), every account, and the
 * people on the lists once they have loaded. Phones show only the first: four words must fit.
 */
export function adminTabItems(
  counts: { look: number; accounts: number; lists?: number },
  phone: boolean,
): { value: AdminTab; label: string; count?: number | string }[] {
  return [
    { value: 'overview', label: 'Overview', count: counts.look > 0 ? counts.look : undefined },
    { value: 'accounts', label: 'Accounts', count: phone ? undefined : count(counts.accounts) },
    {
      value: 'lists',
      label: 'Lists',
      count: phone || !counts.lists ? undefined : count(counts.lists),
    },
    { value: 'messages', label: 'Messages' },
  ];
}
