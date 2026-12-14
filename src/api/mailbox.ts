import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isApiError } from './client';
import { conversationKeys, refreshDomain } from './conversations';
import { OFFLINE_REPLY } from '../lib/offline';
import {
  ListMailboxThreadsResponseSchema,
  ListSentFilesResponseSchema,
  MailThreadSchema,
  SendMailReplyResponseSchema,
  type ListMailboxThreadsResponse,
  type ListSentFilesResponse,
  type MailThread,
  type SendMailReplyRequest,
  type SendMailReplyResponse,
} from '../contracts/mailbox';

/** The backend gives Gmail 20 seconds to answer; wait a little longer than that. */
const MAILBOX_TIMEOUT_MS = 25_000;
/**
 * A reply reads the conversation (20 seconds) and then sends (30 seconds, or 60 with files);
 * wait past both. Files also take time to go up.
 */
const SEND_REPLY_TIMEOUT_MS = 60_000;
const SEND_FILES_TIMEOUT_MS = 120_000;

export const mailboxKeys = {
  threads: (pageToken: string | null) => ['mailbox', 'threads', pageToken] as const,
  thread: (threadId: string) => ['mailbox', 'thread', threadId] as const,
  sentFiles: ['mailbox', 'sentFiles'] as const,
};

export async function listMailboxThreads(
  pageToken: string | null,
  signal?: AbortSignal,
): Promise<ListMailboxThreadsResponse> {
  const query = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : '';
  return ListMailboxThreadsResponseSchema.parse(
    await api.get<unknown>(`/api/mailbox/threads${query}`, { signal }, MAILBOX_TIMEOUT_MS),
  );
}

export async function readMailThread(threadId: string, signal?: AbortSignal): Promise<MailThread> {
  return MailThreadSchema.parse(
    await api.get<unknown>(
      `/api/mailbox/threads/${encodeURIComponent(threadId)}`,
      { signal },
      MAILBOX_TIMEOUT_MS,
    ),
  );
}

export async function sendMailReply(
  threadId: string,
  input: SendMailReplyRequest,
): Promise<SendMailReplyResponse> {
  return SendMailReplyResponseSchema.parse(
    await api.post<unknown>(
      `/api/mailbox/threads/${encodeURIComponent(threadId)}/replies`,
      input,
      undefined,
      input.files || input.sentFiles ? SEND_FILES_TIMEOUT_MS : SEND_REPLY_TIMEOUT_MS,
    ),
  );
}

/**
 * One attached file: a download. With `view`, the user's own PDF or picture opens in the tab
 * instead (`opensInTab`); the backend keeps any other file a download.
 */
export const attachmentUrl = (messageId: string, partId: string, view = false): string =>
  `/api/mailbox/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(partId)}${view ? '?view=1' : ''}`;

/** "Your files": what the user sent before, read from Gmail's Sent folder each time. */
export async function listSentFiles(signal?: AbortSignal): Promise<ListSentFilesResponse> {
  return ListSentFilesResponseSchema.parse(
    await api.get<unknown>('/api/mailbox/sent-files', { signal }, MAILBOX_TIMEOUT_MS),
  );
}

/**
 * Mail is read live from Gmail and never kept: nothing stays in the cache once the page is left,
 * a failed read is shown instead of retried, and coming back to the window does not read again.
 */
const LIVE_READ = { retry: false, gcTime: 0, refetchOnWindowFocus: false } as const;

export function useMailboxThreads(pageToken: string | null) {
  return useQuery({
    queryKey: mailboxKeys.threads(pageToken),
    queryFn: ({ signal }) => listMailboxThreads(pageToken, signal),
    ...LIVE_READ,
  });
}

/** Read when the reply box asks for it; like all mail, it is not kept once the box is gone. */
export function useSentFiles(enabled: boolean) {
  return useQuery({
    queryKey: mailboxKeys.sentFiles,
    queryFn: ({ signal }) => listSentFiles(signal),
    enabled,
    ...LIVE_READ,
  });
}

/**
 * The one read of a thread that every part of the page shares. A read that noted a reply the user
 * wrote in Gmail itself may have taken the conversation out of Needs action, so the app's data is
 * read again; that never reads the thread again. The read is not cancelled when the page lets go
 * of it: the reply is noted by the first read that reaches the server, and only its answer says so.
 */
function useThreadRead(threadId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: mailboxKeys.thread(threadId),
    queryFn: async () => {
      const thread = await readMailThread(threadId);
      if (thread.repliesNoted > 0) refreshDomain(queryClient);
      return thread;
    },
    enabled,
    ...LIVE_READ,
  });
}

export function useMailThread(threadId: string) {
  return useThreadRead(threadId, true);
}

/**
 * Whether the page offers Reply: false with no conversation, and once the conversation is read and
 * a reply to it would reach nobody (a no-reply or system address, or one whose own mail says so).
 * True until then, and for an older server that does not say. The same read as `useMailThread`,
 * so the page asks Gmail once.
 */
export function useCanReply(threadId: string | null): boolean {
  const { data } = useThreadRead(threadId ?? '', !!threadId);
  return !!threadId && data?.canReply !== false;
}

const GMAIL_STATUS_KEY = ['gmailStatus'] as const;

/** The Gmail connection status, which the app shell already keeps fresh. */
const useGmailStatus = () =>
  useQuery({
    queryKey: GMAIL_STATUS_KEY,
    queryFn: ({ signal }) => api.getGmailStatus({ signal }),
  });

export function useGmailAddress(): string | null {
  return useGmailStatus().data?.gmailEmail ?? null;
}

/** False when Gmail is connected for reading only; undefined while that is not known yet. */
export function useCanSendMail(): boolean | undefined {
  const { data } = useGmailStatus();
  return data ? data.canSend === true : undefined;
}

/**
 * Sends a reply once. It is never repeated by the app: after any outcome the conversation is read
 * again, so the user sees for themselves whether the reply is there.
 */
export function useSendMailReply(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SendMailReplyRequest) => sendMailReply(threadId, input),
    retry: false,
    // Offline the reply is not sent and stays in the box; the toast says so.
    meta: { offlineMessage: OFFLINE_REPLY },
    onError: (error) => {
      // The backend learned that this connection may not send: show "Allow sending".
      if (isApiError(error) && error.code === 'GMAIL_SEND_NOT_ALLOWED')
        void queryClient.invalidateQueries({ queryKey: GMAIL_STATUS_KEY });
    },
    onSettled: (_data, _error, input) => {
      void queryClient.invalidateQueries({ queryKey: mailboxKeys.thread(threadId) });
      if (input.files) void queryClient.invalidateQueries({ queryKey: mailboxKeys.sentFiles });
      // A sent reply turns the conversation's request to "Replied".
      void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
    },
  });
}
