import { differenceInCalendarDays, format } from 'date-fns';
import type { ConversationDetail, ConversationRequest } from '../contracts/conversation';
import { isLinkedInMessages, LINKEDIN_REPLY } from './linkedInMessage';
import { askingMessageId } from './mailThread';
import { CLOSED_REASON_LABEL, fakeOfferStep, mailDate, parseSender, requestPastDue } from './mails';
import { MISSED, missedWhy } from './missed';

/*
 * The Next step's look (owner, 30 Nov 2026, mock `NEXTSTEP-mock/`, "A+"): the state and the date
 * on one line on top, the step in the AI's words, one main button, and a light round it while it
 * needs the user, until they act.
 */

/** Where the step stands, as the look tells it. */
export type StepTone = 'needs' | 'late' | 'waiting' | 'done' | 'missed';

export function stepTone(asked: ConversationRequest, now = new Date()): StepTone {
  if (asked.missed) return 'missed';
  if (asked.state === 'REPLIED') return 'waiting';
  if (asked.state === 'DONE') return 'done';
  return requestPastDue(asked, now) ? 'late' : 'needs';
}

/** The light runs while the step needs the user. A probable fake offer's safe step gets none. */
export const stepLit = (tone: StepTone, fake: boolean) =>
  !fake && (tone === 'needs' || tone === 'late');

/** The light's colour: soft white while Read again reads the mail, else warm, red tones when late. */
export function stepLight(tone: StepTone, rereading: boolean): 'warm' | 'late' | 'work' {
  if (rereading) return 'work';
  return tone === 'late' ? 'late' : 'warm';
}

/** A company's mailbox name without its team word: "Hooli Talent" → "Hooli". */
const TEAM_WORDS =
  /\s+(hiring|team|talent|support|recruiting|recruitment|careers|desk|people|hr|talent acquisition)(\s+(team|desk))?$/i;
/** "People Team, Meridian Health" → "Meridian Health". */
const TEAM_FIRST = /^(?:people|hr|talent|hiring)\s+team,\s*(.+)$/i;

/**
 * The name a button uses: a person's first name ("Marco"), or a company's own name
 * ("Kestrel Labs" for "Kestrel Labs Hiring"). Null without a sender.
 */
export function shortName(sender: string | null): string | null {
  if (!sender?.trim()) return null;
  const name = parseSender(sender)
    .name.replace(/\s+via\s+linkedin$/i, '')
    .replace(/\s+on behalf of\s+.*$/i, '')
    .trim();
  const first = name.match(TEAM_FIRST);
  if (first) return first[1].trim();
  if (TEAM_WORDS.test(name)) return name.replace(TEAM_WORDS, '').trim() || name;
  if (name.includes('@')) return name;
  // Two or three capitalised words read as a person: "Priya Nair" → "Priya".
  return /^\p{Lu}[\p{L}'’-]*(\s+\p{Lu}[\p{L}'’-]*){1,2}$/u.test(name) ? name.split(/\s+/)[0] : name;
}

/** "Priya's", "Kestrel Labs'". */
export const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

/** "today", "tomorrow", "Wed" within the week, else "Dec 9"; with the time when it has one. */
function dueWhen(at: Date, withTime: boolean, long: boolean, now: Date): string {
  const time = withTime ? `, ${format(at, 'h:mm a')}` : '';
  // Counted from `now`, not the clock: a test's fixed moment gives the same words on any day.
  const offset = differenceInCalendarDays(at, now);
  if (offset === 0) return `today${time}`;
  if (offset === 1) return `tomorrow${time}`;
  if (offset === -1) return `yesterday${time}`;
  const days = Math.abs(offset);
  if (long) return `${format(at, 'EEE, MMM d')}${time}`;
  return `${format(at, days < 7 ? 'EEE' : 'MMM d')}${time}`;
}

/** The deadline as a local moment: a date with no time is that calendar day everywhere. */
function deadlineDate(asked: ConversationRequest): Date | null {
  if (!asked.deadline) return null;
  const at = new Date(asked.deadline);
  return asked.deadlinePrecision === 'DATE'
    ? new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())
    : at;
}

/** "Tue, Dec 1, 3:00 PM IST" from the interview words the AI read; ISO dates made readable. */
export function interviewWords(interview: { date: string | null; time: string | null } | null) {
  if (!interview) return null;
  const iso = interview.date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = iso ? format(new Date(+iso[1], +iso[2] - 1, +iso[3]), 'EEE, MMM d') : interview.date;
  // "3:00 PM to 4:00 PM IST" → "3:00 PM IST": the start is what the user needs.
  const time = interview.time?.replace(/\s*(?:–|-|to)\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM)?/i, '');
  return [date, time].filter(Boolean).join(', ') || null;
}

/** "Tuesday" → "by Tuesday"; words that already say it stay as they are. */
function deadlineWords(words: string): string {
  const text = words.trim().replace(/\.$/, '');
  // "Within 3 days" → "within 3 days"; a day's own name keeps its capital.
  if (/^(by|before|within|until|no later)\b/i.test(text))
    return text.charAt(0).toLowerCase() + text.slice(1);
  return `by ${text}`;
}

/** When the step is due, as the top line says it; empty when nothing is known. */
function whenParts(detail: ConversationDetail, long: boolean, now: Date): string[] {
  const asked = detail.conversation.request!;
  const at = deadlineDate(asked);
  if (at) {
    const withTime = asked.deadlinePrecision === 'DATETIME';
    if (requestPastDue(asked, now)) return [`was due ${dueWhen(at, withTime, long, now)}`];
    const days = differenceInCalendarDays(at, now);
    return days > 1
      ? [`Due ${dueWhen(at, withTime, long, now)}`, `in ${days} days`]
      : [`Due ${dueWhen(at, withTime, long, now)}`];
  }
  const interview = interviewWords(detail.conversation.interview);
  if (interview) return [`Interview ${interview}`];
  const words = detail.mails.find((mail) => mail.id === asked.emailId)?.actionDeadline;
  return words?.trim() ? [deadlineWords(words)] : [];
}

/** The sender who asked: the mail that makes the request. */
const askerOf = (detail: ConversationDetail) =>
  detail.mails.find((mail) => mail.id === detail.conversation.request?.emailId)?.sender ??
  detail.conversation.sender;

/** A step from LinkedIn's mail "Priya Nair sent you a message": it is done on LinkedIn. */
export function onLinkedIn(detail: ConversationDetail): boolean {
  const asked = detail.conversation.request;
  return !!asked && !asked.canReply && isLinkedInMessages(askerOf(detail));
}

/**
 * The line on top of the step (owner, 30 Nov 2026): its state first, then when. "Needs you · Due
 * Wed, 11:59 PM · in 2 days", "Overdue · was due today, 8:00 AM", "Waiting on Ravi · since Nov
 * 28", "Done · Your reply answered it · Oct 11", "Missed · was due Nov 17". `long` spells the day
 * out.
 */
export function stepTopLine(detail: ConversationDetail, long = false, now = new Date()): string[] {
  const asked = detail.conversation.request!;
  const tone = stepTone(asked, now);
  if (tone === 'missed') return [MISSED.label, missedWhy(asked, !long)].filter(isText);
  if (tone === 'done')
    return [
      'Done',
      asked.closedReason ? CLOSED_REASON_LABEL[asked.closedReason] : null,
      asked.closedAt ? mailDate(asked.closedAt) : null,
    ].filter(isText);
  if (tone === 'waiting') {
    const who = shortName(askerOf(detail));
    const since = asked.repliedAt
      ? `since ${dueWhen(new Date(asked.repliedAt), false, long, now)}`
      : null;
    return [who ? `Waiting on ${who}` : 'Waiting for their answer', since].filter(isText);
  }
  return [tone === 'late' ? 'Overdue' : 'Needs you', ...whenParts(detail, long, now)];
}

const isText = (part: string | null): part is string => !!part;

/**
 * The step's one main button: answer the mail, show the mail that holds the link, or open the
 * LinkedIn chat that LinkedIn's mail points to (read from that mail, so the thread is needed).
 */
export type StepAction =
  | { kind: 'reply'; label: string }
  | { kind: 'show'; label: string; messageId: string }
  | { kind: 'linkedin'; label: string; threadId: string; messageId: string };

export function stepAction(detail: ConversationDetail, now = new Date()): StepAction | null {
  const asked = detail.conversation.request;
  if (!asked || !stepLit(stepTone(asked, now), !!fakeOfferStep(detail.conversation))) return null;
  const name = shortName(askerOf(detail));
  if (asked.askKind === 'REPLY_BY_MAIL' && asked.canReply)
    return { kind: 'reply', label: name ? `Reply to ${name}` : 'Reply' };
  const messageId = askingMessageId(detail);
  if (!messageId) return null;
  const threadId = detail.conversation.threadId;
  if (threadId && onLinkedIn(detail))
    return { kind: 'linkedin', label: LINKEDIN_REPLY, threadId, messageId };
  return {
    kind: 'show',
    label: name ? `Show ${possessive(name)} mail` : 'Show the mail',
    messageId,
  };
}

/**
 * Under the button of a step done outside mail, while the sender reads replies: the short way it
 * closes. An interview needs no such line: going to it is the step.
 */
export function stepShortNote(detail: ConversationDetail): string | null {
  const asked = detail.conversation.request;
  if (!asked || asked.askKind !== 'OUTSIDE_MAIL' || !asked.canReply) return null;
  if (!asked.deadline && interviewWords(detail.conversation.interview)) return null;
  const name = shortName(askerOf(detail));
  return `Done? Reply to tell ${name ?? 'them'}, or wait for them to confirm.`;
}
