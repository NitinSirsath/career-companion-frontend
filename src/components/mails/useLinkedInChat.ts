import { useMailThread } from '../../api/mailbox';
import { linkedInChat } from '../../lib/linkedInMessage';

/** The LinkedIn chat of a conversation, from the same Gmail read as the page's mails. */
export function useLinkedInChat(threadId: string): string | null {
  const thread = useMailThread(threadId);
  return thread.data ? linkedInChat(thread.data.messages) : null;
}
