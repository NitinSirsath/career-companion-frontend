import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AdminAccountResponseSchema,
  AdminFreeAIMoneySchema,
  AdminFreeAIRetryResponseSchema,
  AdminFreeAISchema,
  AdminOverviewSchema,
  AdminReadWaitingResponseSchema,
  type AdminAccount,
  type AdminOverview,
} from '../contracts/admin';
import { api, isApiError } from './client';

/** The Admin page (owner, 18 Nov 2026). The server answers 404 to anyone not in ADMIN_EMAILS. */
export const adminKeys = {
  overview: ['admin', 'overview'] as const,
  money: ['admin', 'freeAIMoney'] as const,
};

/** The server's words for a refused admin action, or a plain "try again". */
export const problem = (err: unknown) =>
  isApiError(err) && err.kind === 'http' && err.status !== undefined && err.status < 500
    ? err.message
    : 'This did not go through. Try again.';

export function useAdminOverview() {
  return useQuery({
    queryKey: adminKeys.overview,
    queryFn: async ({ signal }) =>
      AdminOverviewSchema.parse(await api.get<unknown>('/api/admin', { signal })),
  });
}

/** Asked from OpenRouter on each load; a slow answer never holds up the rest of the page. */
export function useFreeAIMoney() {
  return useQuery({
    queryKey: adminKeys.money,
    queryFn: async ({ signal }) =>
      AdminFreeAIMoneySchema.parse(await api.get<unknown>('/api/admin/free-ai-money', { signal })),
    retry: false,
  });
}

/** The overview with one account changed, so the page shows it at once. */
const withAccount = (account: AdminAccount) => (overview: AdminOverview | undefined) =>
  overview && {
    ...overview,
    accounts: overview.accounts.map((row) => (row.id === account.id ? account : row)),
  };

/** Puts the changed account into the overview, so the page shows it at once. */
function useAccountChange(send: (input: { id: string; reason?: string }) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; reason?: string }) =>
      AdminAccountResponseSchema.parse(await send(input)).account,
    onSuccess: (account: AdminAccount) =>
      queryClient.setQueryData<AdminOverview>(adminKeys.overview, withAccount(account)),
  });
}

export const useSuspendAccount = () =>
  useAccountChange(({ id, reason }) =>
    api.post<unknown>(`/api/admin/accounts/${id}/suspend`, { reason }),
  );

export const useResumeAccount = () =>
  useAccountChange(({ id }) => api.post<unknown>(`/api/admin/accounts/${id}/resume`));

/** Sends one account's waiting mails to the AI again; answers how many went (owner, 13 Dec 2026). */
export function useReadWaiting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      AdminReadWaitingResponseSchema.parse(
        await api.post<unknown>(`/api/admin/accounts/${id}/read-waiting`),
      ),
    onSuccess: ({ account }) =>
      queryClient.setQueryData<AdminOverview>(adminKeys.overview, withAccount(account)),
  });
}

/** Try free AI now: ends its pauses and reads everyone's waiting mails; answers how many accounts. */
export function useRetryFreeAI() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      AdminFreeAIRetryResponseSchema.parse(await api.post<unknown>('/api/admin/free-ai/retry'))
        .accounts,
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKeys.overview }),
  });
}

/** The owner's free AI switch: `true` switches it off, `false` on. */
export function useSwitchFreeAI() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (off: boolean) =>
      AdminFreeAISchema.parse(await api.post<unknown>('/api/admin/free-ai/switch', { off })),
    onSuccess: (freeAI) => {
      queryClient.setQueryData<AdminOverview>(
        adminKeys.overview,
        (overview) => overview && { ...overview, freeAI },
      );
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview });
    },
  });
}
