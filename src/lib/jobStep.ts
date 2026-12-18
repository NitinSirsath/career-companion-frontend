import type { ConversationDetail, ConversationRequest } from '../contracts/conversation';
import { askingMessageId } from './mailThread';
import { mailDate, parseSender, repliedLine } from './mails';

/** Asks the conversation on the page to open a folded mail; `detail` is its Gmail message ID. */
export const OPEN_MAIL_EVENT = 'northlist:open-mail';

/** How long a folded mail takes to slide open (the `Collapse`'s 240 ms), and a little more. */
const MAIL_OPEN_MS = 280;

/**
 * Scrolls to a mail of the conversation and flashes it, so the user sees which mail asks. A folded
 * mail opens first, then the page scrolls to the whole mail.
 */
export function showMail(gmailMessageId: string) {
  const mail = document.getElementById(`mail-${gmailMessageId}`);
  if (!mail) return;
  if (mail.dataset.folded === 'true') {
    window.dispatchEvent(new CustomEvent(OPEN_MAIL_EVENT, { detail: gmailMessageId }));
    window.setTimeout(() => flash(mail), MAIL_OPEN_MS);
  } else flash(mail);
}

function flash(mail: HTMLElement) {
  mail.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  mail.classList.remove('animate-flash');
  void mail.offsetWidth;
  mail.classList.add('animate-flash');
}

/**
 * What closes an open request, or what became of the user's reply (owner, 24 Oct 2026). On phones
 * "I did this" is right under the note, in the step's sheet, not in a "⋯".
 */
export function stepNote(
  asked: ConversationRequest,
  pastDue: boolean,
  phone = false,
  linkedIn = false,
): string | null {
  if (asked.state === 'REPLIED') return repliedNote(asked);
  if (asked.state !== 'OPEN') return null;
  if (asked.replyRead === 'NOT_ANSWERED' && asked.repliedAt)
    return `${repliedLine(asked.repliedAt)}, but your reply does not answer this yet.`;
  const how = howItCloses(asked, pastDue, phone, linkedIn);
  // They answered the user's question (owner, 17 Nov 2026): the ask stands again.
  if (asked.replyRead !== 'THEY_ANSWERED') return how;
  const when = asked.theyAnsweredAt ? ` ${mailDate(asked.theyAnsweredAt)}` : '';
  return `They answered your question${when}. ${how}`;
}

/** Under a replied step: a question back waits for them; an unread reply can't tell. */
function repliedNote(asked: ConversationRequest): string | null {
  if (asked.replyRead === 'ASKED_BACK')
    return 'You asked them a question. Waiting for their reply.';
  return asked.replyRead === 'NOT_READ'
    ? "The AI could not read your reply, so it can't tell if this is done."
    : null;
}

/** What closes an open step. One from LinkedIn's mail is done on LinkedIn (`linkedIn`). */
function howItCloses(
  asked: ConversationRequest,
  pastDue: boolean,
  phone: boolean,
  linkedIn: boolean,
): string {
  if (asked.askKind === 'REPLY_BY_MAIL')
    return pastDue
      ? 'Closes when your reply answers it, or when you set the application to Rejected or Closed.'
      : 'Closes by itself when your reply answers it.';
  if (asked.askKind === 'OUTSIDE_MAIL' && asked.canReply)
    return 'Closes by itself when you reply that you did it, or when they confirm it.';
  const where = phone ? '' : ' in "⋯"';
  if (linkedIn) return `When you've replied on LinkedIn, choose "I did this"${where}.`;
  return asked.canReply
    ? `When you have done it, choose "I did this"${where}.`
    : `This sender can't get a reply. When you've done it, choose "I did this"${where}.`;
}

/** The step closed by the user's own reply: it answered or declined it. */
export const closedByYourReply = (asked: Pick<ConversationRequest, 'closedReason'>) =>
  asked.closedReason === 'YOUR_REPLY' || asked.closedReason === 'YOU_DECLINED';

/** The mail a step's sheet can show: the one that closed it, or the one that asks. */
export function stepSource(
  detail: ConversationDetail,
): { label: string; messageId: string } | null {
  const asked = detail.conversation.request!;
  if (asked.state === 'DONE')
    return asked.closedByMessageId
      ? {
          label: closedByYourReply(asked) ? 'Show your reply' : 'Show that mail',
          messageId: asked.closedByMessageId,
        }
      : null;
  const source = detail.mails.find((mail) => mail.id === asked.emailId);
  const messageId = askingMessageId(detail);
  if (!source || !messageId) return null;
  // "Priya Nair's mail · Nov 25" (owner, 30 Nov 2026): who and when, with no label.
  const who = source.sender ? `${parseSender(source.sender).name}’s mail` : 'The mail';
  return { label: `${who} · ${mailDate(source.receivedAt)}`, messageId };
}

/**
 * Under a closed step on a phone (owner, 13 Nov 2026): why it closed, and what Reopen does. The
 * closing reason itself shows beside the step's state.
 */
export function reopenNote(asked: ConversationRequest): string | null {
  if (asked.state === 'REPLIED' && asked.replyRead === 'ASKED_BACK')
    return 'Reopen puts it back on your list before they answer.';
  if (asked.state === 'REPLIED')
    return 'Your reply closed this step by itself. Reopen puts it back on your list.';
  if (asked.state === 'DONE') return 'Reopen puts it back on your list.';
  return null;
}
