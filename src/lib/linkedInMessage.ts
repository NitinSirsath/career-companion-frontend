import { mailAddressOf, type MailMessage } from '../contracts/mailbox';

/**
 * LinkedIn's mail "Priya Nair sent you a message" (owner, 14 Dec 2026). It holds only the first
 * words of the message, and a reply to its address reaches nobody: the message and the reply are
 * on LinkedIn. The server makes it a step, "Read Priya Nair's message on LinkedIn and reply there".
 */
const LINKEDIN_MESSAGES = 'messages-noreply@linkedin.com';

/** The chat link in that mail: `https://www.linkedin.com/comm/messaging/thread/<id>?…`. */
const CHAT_LINK = /https:\/\/www\.linkedin\.com\/(?:comm\/)?messaging\/thread\/([\w%=-]+)/;

export const LINKEDIN_REPLY = 'Reply on LinkedIn';
export const LINKEDIN_NOTE = 'This message is on LinkedIn. Read all of it, and reply, there.';

/** True for LinkedIn's address that sends "Priya Nair sent you a message". */
export const isLinkedInMessages = (sender: string | null | undefined) =>
  !!sender && mailAddressOf(sender) === LINKEDIN_MESSAGES;

/**
 * The LinkedIn chat that the newest of those mails points to; null when the conversation has
 * none. Only the chat's own address is kept: never the tracking and sign-in parts after `?`.
 */
export function linkedInChat(messages: readonly MailMessage[]): string | null {
  for (const message of [...messages].reverse()) {
    if (!isLinkedInMessages(message.from)) continue;
    const id = CHAT_LINK.exec(`${message.text ?? ''}\n${message.html ?? ''}`)?.[1];
    if (id) return `https://www.linkedin.com/messaging/thread/${id}/`;
  }
  return null;
}

/** Opens the chat in a new tab; a phone with the LinkedIn app may open it there. */
export const openLinkedInChat = (chat: string) => {
  window.open(chat, '_blank', 'noopener,noreferrer');
};
