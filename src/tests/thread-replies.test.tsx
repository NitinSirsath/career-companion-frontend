// @vitest-environment jsdom
/**
 * A reply the user wrote in Gmail itself (owner, 14 Dec 2026): when opening the mail notes it, the
 * conversation may have left Needs action, so the app's data is read again at once.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../api/client';
import { useCanReply, useMailThread } from '../api/mailbox';
import { DOMAIN_QUERY_KEYS } from '../lib/processingRefresh';

const THREAD = { threadId: 'thread-1', subject: 'Interview', messages: [], replyTo: null };

/** Answers like the real fetch: a request cancelled before its answer never gets it. */
function answers(answer: Promise<unknown>) {
  return (_path: string, options?: RequestInit) =>
    new Promise((resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
      void answer.then(resolve);
    });
}

function setup(answer: Record<string, unknown>) {
  const get = vi
    .spyOn(api, 'get')
    .mockImplementation(answers(Promise.resolve({ ...THREAD, ...answer })));
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  // Strict mode mounts the page twice, as a page that lets go of a read and takes it up again.
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </StrictMode>
  );
  return { get, invalidate, wrapper };
}
const refreshed = (invalidate: ReturnType<typeof setup>['invalidate']) =>
  invalidate.mock.calls.map(([filters]) => filters?.queryKey);

afterEach(() => vi.restoreAllMocks());

describe('opening a mail whose reply was written in Gmail', () => {
  it('reads the app data again when the read noted a reply, and never the thread', async () => {
    const { get, invalidate, wrapper } = setup({ repliesNoted: 1 });
    const { result } = renderHook(
      () => ({ thread: useMailThread('thread-1'), canReply: useCanReply('thread-1') }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.thread.data?.repliesNoted).toBe(1));
    expect(refreshed(invalidate)).toEqual(DOMAIN_QUERY_KEYS.map((key) => [key]));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('still reads the app data again when the page let go of the read before it answered', async () => {
    const { invalidate, wrapper } = setup({});
    let answer: (thread: unknown) => void = () => {};
    vi.spyOn(api, 'get').mockImplementation(answers(new Promise((resolve) => (answer = resolve))));
    const { unmount } = renderHook(() => useMailThread('thread-1'), { wrapper });
    unmount();
    answer({ ...THREAD, repliesNoted: 1 });
    await waitFor(() =>
      expect(refreshed(invalidate)).toEqual(DOMAIN_QUERY_KEYS.map((key) => [key])),
    );
  });

  it('reads nothing again when no reply was noted, or the server is older', async () => {
    for (const answer of [{ repliesNoted: 0 }, {}]) {
      const { invalidate, wrapper } = setup(answer);
      const { result } = renderHook(() => useMailThread('thread-1'), { wrapper });
      await waitFor(() => expect(result.current.data?.repliesNoted).toBe(0));
      expect(invalidate).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    }
  });
});
