import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AdminCoreListResponseSchema,
  CoreMembershipSchema,
  type CoreMembership,
} from '../contracts/coreList';
import { api } from './client';

/** The core list (owner, 18 Dec 2026): the user's own place on it, and the Admin page's list. */
export const coreListKeys = {
  mine: ['coreList', 'mine'] as const,
  admin: ['admin', 'coreList'] as const,
};

/** Whether the signed-in user is on the core list. Asked only where the join button shows. */
export function useCoreMembership(enabled: boolean) {
  return useQuery({
    queryKey: coreListKeys.mine,
    queryFn: async ({ signal }) =>
      CoreMembershipSchema.parse(await api.get<unknown>('/api/core-list', { signal })),
    enabled,
    staleTime: Infinity,
  });
}

/** Joins (`true`) or leaves (`false`); the answer is the user's place from then on. */
export function useSetCoreMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (member: boolean): Promise<CoreMembership> =>
      CoreMembershipSchema.parse(await api.post<unknown>('/api/core-list', { member })),
    onSuccess: (membership) => {
      queryClient.setQueryData(coreListKeys.mine, membership);
      void queryClient.invalidateQueries({ queryKey: coreListKeys.admin });
    },
  });
}

export function useAdminCoreList() {
  return useQuery({
    queryKey: coreListKeys.admin,
    queryFn: async ({ signal }) =>
      AdminCoreListResponseSchema.parse(await api.get<unknown>('/api/admin/core-list', { signal }))
        .members,
  });
}
