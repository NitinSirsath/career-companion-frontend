import { describe, expect, it } from 'vitest';
import type { ConversationDetail, ConversationRequest } from '../contracts/conversation';
import {
  interviewWords,
  possessive,
  shortName,
  stepAction,
  stepLight,
  stepLit,
  stepShortNote,
  stepTone,
  stepTopLine,
} from '../lib/nextStep';
import { READING_LIGHTS, readingRows } from '../lib/readingRows';
import { makeConversation, makeConversationMail } from './fixtures';

// Monday 30 Nov 2026, 3:00 PM, and the other moments, in the test's own time zone.
const NOW = new Date(2026, 10, 30, 15, 0);
const WED_NIGHT = new Date(2026, 11, 2, 23, 59).toISOString();
const THIS_MORNING = new Date(2026, 10, 30, 8, 0).toISOString();
const SAT_EVENING = new Date(2026, 10, 28, 18, 40).toISOString();

function detailWith(
  request: Partial<ConversationRequest> | null,
  more: Partial<ConversationDetail['conversation']> = {},
  mail: Parameters<typeof makeConversationMail>[0] = {},
): ConversationDetail {
  const base = makeConversation().request!;
  return {
    conversation: makeConversation({
      request: request === null ? null : { ...base, ...request },
      ...more,
    }),
    mails: [makeConversationMail(mail)],
    sentAt: [],
    replyChoices: [],
  };
}

describe('the Next step look (owner, 30 Nov 2026)', () => {
  it('tells where a step stands', () => {
    const asked = makeConversation().request!;
    expect(stepTone({ ...asked, deadline: WED_NIGHT, deadlinePrecision: 'DATETIME' }, NOW)).toBe(
      'needs',
    );
    expect(stepTone({ ...asked, deadline: THIS_MORNING, deadlinePrecision: 'DATETIME' }, NOW)).toBe(
      'late',
    );
    expect(stepTone({ ...asked, state: 'REPLIED', repliedAt: SAT_EVENING }, NOW)).toBe('waiting');
    expect(stepTone({ ...asked, state: 'DONE' }, NOW)).toBe('done');
    expect(
      stepTone({ ...asked, missed: { reason: 'QUIET', since: '2026-11-29T00:00:00.000Z' } }, NOW),
    ).toBe('missed');
  });

  it('lights only a step that needs the user, never a fake offer, white while it is read again', () => {
    expect(stepLit('needs', false)).toBe(true);
    expect(stepLit('late', false)).toBe(true);
    expect(stepLit('needs', true)).toBe(false);
    expect(stepLit('waiting', false)).toBe(false);
    expect(stepLit('done', false)).toBe(false);
    expect(stepLit('missed', false)).toBe(false);
    expect(stepLight('needs', false)).toBe('warm');
    expect(stepLight('late', false)).toBe('late');
    expect(stepLight('late', true)).toBe('work');
  });

  it('names a person by first name and a company without its team word', () => {
    expect(shortName('Priya Nair <priya@vandelay.example>')).toBe('Priya');
    expect(shortName('Meera Joshi via LinkedIn <inmail@linkedin.example.com>')).toBe('Meera');
    expect(shortName('Kestrel Labs Hiring <hiring@kestrel.example.com>')).toBe('Kestrel Labs');
    expect(shortName('Hooli Talent <talent@hooli.example>')).toBe('Hooli');
    expect(shortName('People Team, Meridian Health <offers@meridian.example.org>')).toBe(
      'Meridian Health',
    );
    expect(
      shortName('VerifyRight on behalf of Meridian Health <no-reply@verify.example.net>'),
    ).toBe('VerifyRight');
    expect(shortName('jobs@stark.example.com')).toBe('jobs@stark.example.com');
    expect(shortName(null)).toBeNull();
    expect(possessive('Priya')).toBe('Priya’s');
    expect(possessive('Kestrel Labs')).toBe('Kestrel Labs’');
  });

  it('puts the state and when on the line on top', () => {
    const soon = detailWith({ deadline: WED_NIGHT, deadlinePrecision: 'DATETIME' });
    expect(stepTopLine(soon, false, NOW)[0]).toBe('Needs you');
    expect(stepTopLine(soon, false, NOW)[2]).toBe('in 2 days');
    expect(stepTopLine(soon, true, NOW)[1]).toMatch(/^Due Wed, Dec 2/);
    const late = detailWith({ deadline: THIS_MORNING, deadlinePrecision: 'DATETIME' });
    expect(stepTopLine(late, false, NOW)).toEqual([
      'Overdue',
      expect.stringMatching(/^was due today, /),
    ]);
    const waiting = detailWith({ state: 'REPLIED', repliedAt: SAT_EVENING });
    expect(stepTopLine(waiting, false, NOW)).toEqual(['Waiting on Priya', 'since Sat']);
    const done = detailWith({ state: 'DONE', closedReason: 'YOUR_REPLY' });
    expect(stepTopLine(done, false, NOW)).toEqual(['Done', 'Your reply answered it']);
  });

  it('shows the interview time, or the mail’s own words, when there is no date to read', () => {
    const interview = detailWith(
      { deadline: null, deadlinePrecision: null, askKind: 'OUTSIDE_MAIL' },
      { interview: { date: '2026-12-01', time: '3:00 PM to 4:00 PM IST' } },
    );
    expect(stepTopLine(interview, false, NOW)).toEqual([
      'Needs you',
      'Interview Tue, Dec 1, 3:00 PM IST',
    ]);
    expect(interviewWords({ date: 'Thursday 3 Dec', time: '2:00 PM IST' })).toBe(
      'Thursday 3 Dec, 2:00 PM IST',
    );
    expect(interviewWords(null)).toBeNull();
    const words = detailWith(
      { deadline: null, deadlinePrecision: null },
      {},
      { actionDeadline: 'Tuesday' },
    );
    expect(stepTopLine(words, false, NOW)).toEqual(['Needs you', 'by Tuesday']);
    const within = detailWith(
      { deadline: null, deadlinePrecision: null },
      {},
      { actionDeadline: 'Within 3 working days' },
    );
    expect(stepTopLine(within, false, NOW)).toEqual(['Needs you', 'within 3 working days']);
  });

  it('gives one main button: Reply for an answer by mail, the mail for anything else', () => {
    expect(stepAction(detailWith({ deadline: null }), NOW)).toEqual({
      kind: 'reply',
      label: 'Reply to Priya',
    });
    expect(stepAction(detailWith({ deadline: null, askKind: 'OUTSIDE_MAIL' }), NOW)).toEqual({
      kind: 'show',
      label: 'Show Priya’s mail',
      messageId: 'message-1',
    });
    // A sender no reply can reach: the mail, not Reply.
    expect(stepAction(detailWith({ deadline: null, canReply: false }), NOW)?.kind).toBe('show');
    // Waiting, done, or a fake offer: no main button.
    expect(stepAction(detailWith({ state: 'REPLIED', repliedAt: SAT_EVENING }), NOW)).toBeNull();
    expect(stepAction(detailWith({ state: 'DONE' }), NOW)).toBeNull();
    expect(
      stepAction(detailWith({ deadline: null }, { fakeOfferWarning: 'Asks for a fee' }), NOW),
    ).toBeNull();
    expect(stepAction(detailWith(null), NOW)).toBeNull();
  });

  it('says in short how a step done outside mail closes, but not for an interview', () => {
    expect(stepShortNote(detailWith({ askKind: 'OUTSIDE_MAIL' }))).toBe(
      'Done? Reply to tell Priya, or wait for them to confirm.',
    );
    expect(stepShortNote(detailWith({ askKind: 'REPLY_BY_MAIL' }))).toBeNull();
    expect(stepShortNote(detailWith({ askKind: 'OUTSIDE_MAIL', canReply: false }))).toBeNull();
    expect(
      stepShortNote(
        detailWith(
          { askKind: 'OUTSIDE_MAIL', deadline: null },
          { interview: { date: 'Tue 1 Dec', time: '3:00 PM' } },
        ),
      ),
    ).toBeNull();
  });
});

describe('the rows the AI is reading', () => {
  it('lights at most three, the first ones still being read', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((key, index) => ({ key, reading: index !== 1 }));
    expect([...readingRows(rows)]).toEqual(['a', 'c', 'd']);
    expect(READING_LIGHTS).toBe(3);
    expect(readingRows([{ key: 'x', reading: false }]).size).toBe(0);
  });
});
