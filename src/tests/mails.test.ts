import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { hasRemoteImages, mailFrameDocument, setsOwnColors } from '../lib/mailHtml';
import {
  ACTION_FILTERS,
  aiReading,
  APPLICATION_FILTERS,
  attachmentInfo,
  CATEGORY_LABEL,
  conversationSummary,
  fakeOfferStep,
  fileSize,
  filtersFromSearch,
  linkProblem,
  mailCompany,
  mailCounts,
  mailDate,
  mailDateTime,
  mailsSearchSchema,
  pageCount,
  parseSender,
  recipientLine,
  recipientNames,
  REQUEST_STATE_LABEL,
  requestControls,
  requestDetail,
  requestPastDue,
  requestTitle,
  scheduleLine,
  snippetText,
  TYPE_OPTIONS,
} from '../lib/mails';
import { makeConversation, makeConversationMail } from './fixtures';

const asked = makeConversation().request!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 11, 15, 0));
});
afterEach(() => vi.useRealTimers());

describe('labels', () => {
  it('shows a confirmation or status mail as "Update"', () => {
    expect(CATEGORY_LABEL.FOLLOW_UP).toBe('Update');
    expect(TYPE_OPTIONS.map((option) => option.label)).toEqual([
      'Recruiter',
      'Interview',
      'Assessment',
      'Offer',
      'Rejection',
      'Update',
      'Career contact',
    ]);
  });

  it('never uses a pipeline word', () => {
    const labels = [
      ...Object.values(CATEGORY_LABEL),
      ...Object.values(REQUEST_STATE_LABEL),
      ...ACTION_FILTERS.map((option) => option.label),
      ...APPLICATION_FILTERS.map((option) => option.label),
    ];
    for (const label of labels)
      expect(label).not.toMatch(/unmatched|processed|relevant|ambiguous/i);
  });
});

describe('senders and counts', () => {
  it("names the company: the application's, else the one the AI read", () => {
    const application = {
      id: '7f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f',
      companyName: 'Northwind Robotics',
      jobTitle: null,
      effectiveStatus: null,
      archived: false,
      decline: null,
      closedAfterDeclineAt: null,
    };
    expect(mailCompany({ company: 'Northwind', application })).toBe('Northwind Robotics');
    expect(mailCompany({ company: 'Quanta Labs', application: null })).toBe('Quanta Labs');
    expect(mailCompany({ company: null, application: null })).toBeNull();
  });

  it('splits a sender into name and address', () => {
    expect(parseSender('Priya Nair <priya@northwind.example>')).toEqual({
      name: 'Priya Nair',
      address: 'priya@northwind.example',
    });
    expect(parseSender('"Nair, Priya" <priya@northwind.example>').name).toBe('Nair, Priya');
    expect(parseSender('<careers@umbrella.example>')).toEqual({
      name: 'careers@umbrella.example',
      address: null,
    });
    expect(parseSender('careers@umbrella.example').name).toBe('careers@umbrella.example');
    expect(parseSender(null).name).toBe('Unknown sender');
  });

  it('says who a message went to', () => {
    const ME = 'me@example.com';
    expect(recipientLine({ sentByUser: false, to: ME, cc: null }, ME)).toBe('to me');
    expect(
      recipientLine(
        { sentByUser: true, to: '"Nair, Priya" <p@x.example>, Sam <s@x.example>', cc: null },
        ME,
      ),
    ).toBe('to Nair, Priya, Sam');
    expect(recipientLine({ sentByUser: true, to: null, cc: null }, ME)).toBeNull();
  });

  it('names the other people on a mail, so the user sees who a reply to all reaches', () => {
    const ME = 'me@example.com';
    const received = {
      sentByUser: false,
      to: `Me Myself <ME@example.com>, Daniel Okafor <daniel@x.example>`,
      cc: '"Fischer, Lena" <lena@x.example>, me+jobs@example.com, sam@x.example',
    };
    expect(recipientLine(received, ME)).toBe(
      'to me, Daniel Okafor · cc Fischer, Lena, sam@x.example',
    );
    // Until the user's own address is known, nobody can be told apart from "me".
    expect(recipientLine(received, null)).toBe('to me');
    // The user was only copied, or the mail came by a list: still "to me" first.
    expect(recipientLine({ sentByUser: false, to: 'team@x.example', cc: ME }, ME)).toBe(
      'to me, team@x.example',
    );
    expect(
      recipientLine({ sentByUser: true, to: 'Priya <p@x.example>', cc: 'Sam <s@x.example>' }, ME),
    ).toBe('to Priya · cc Sam');
    expect(recipientNames(null)).toEqual([]);
    expect(recipientNames('Priya <p@x.example>, s@x.example', 'S@X.example')).toEqual(['Priya']);
  });

  it('counts mails and the ones the user wrote', () => {
    expect(mailCounts(1, 0)).toBe('1 mail');
    expect(mailCounts(4, 2)).toBe('4 mails · 2 from you');
    expect(conversationSummary(makeConversation({ mailCount: 2, sentCount: 1 }))).toBe(
      'Priya Nair · Northwind Robotics · 3 mails · 1 from you',
    );
    expect(
      pageCount({
        items: [makeConversation()],
        metadata: { limit: 20, offset: 0, nextOffset: null },
      }),
    ).toBe('1');
    expect(
      pageCount({
        items: [makeConversation()],
        metadata: { limit: 20, offset: 0, nextOffset: 20 },
      }),
    ).toBe('1+');
  });
});

describe('dates', () => {
  it('shows the time for today, then only the day', () => {
    expect(mailDate(new Date(2026, 9, 11, 10, 42).toISOString())).toBe('Today, 10:42 AM');
    expect(mailDate(new Date(2026, 9, 10, 9, 5).toISOString())).toBe('Yesterday');
    expect(mailDate(new Date(2026, 9, 8, 9, 5).toISOString())).toBe('Oct 8');
    expect(mailDate(new Date(2025, 11, 31, 9, 5).toISOString())).toBe('Dec 31, 2025');
    expect(mailDate(null)).toBe('Date unknown');
  });

  it('always shows the time on a message', () => {
    expect(mailDateTime(new Date(2026, 9, 10, 9, 5).toISOString())).toBe('Yesterday, 9:05 AM');
    expect(mailDateTime(new Date(2026, 9, 9, 18, 10).toISOString())).toBe('Oct 9, 6:10 PM');
  });
});

describe('the action', () => {
  it("uses the AI's words, or a plain title when it gave none", () => {
    expect(requestTitle(asked)).toBe('Send your available dates');
    expect(requestTitle({ ...asked, text: null })).toBe('Action needed');
    expect(requestTitle({ ...asked, text: null, kind: 'FOLLOW_UP' })).toBe('Follow up');
  });

  it('says when it is due or when the user replied', () => {
    expect(requestDetail(asked)).toBe('Due Oct 13, 2026');
    expect(requestDetail({ ...asked, deadline: null })).toBeNull();
    const repliedAt = new Date(2026, 9, 11, 14, 15).toISOString();
    expect(requestDetail({ ...asked, state: 'REPLIED', repliedAt })).toBe(
      'You replied Today, 2:15 PM',
    );
    expect(requestDetail({ ...asked, state: 'DONE' })).toBeNull();
  });

  it('offers what fits the state: no Mark done, "I did this" only outside mail', () => {
    const labels = (
      state: 'OPEN' | 'REPLIED' | 'DONE',
      askKind: 'REPLY_BY_MAIL' | 'OUTSIDE_MAIL' | null = 'REPLY_BY_MAIL',
    ) =>
      requestControls({ ...asked, state, askKind }).map(
        (control) => `${control.label}>${control.state}`,
      );
    expect(labels('OPEN')).toEqual([]);
    expect(labels('OPEN', 'OUTSIDE_MAIL')).toEqual(['I did this>DONE']);
    // A mail read before the AI said how its ask is done may still be closed by hand.
    expect(labels('OPEN', null)).toEqual(['I did this>DONE']);
    expect(labels('DONE')).toEqual(['Reopen>OPEN']);
    expect(labels('REPLIED')).toEqual(['Reopen>OPEN']);
  });

  it('says when an open request is past due, and why a closed one closed', () => {
    expect(requestDetail({ ...asked, deadline: '2026-10-10T00:00:00.000Z' })).toBe(
      'Past due · Oct 10, 2026',
    );
    expect(requestPastDue({ ...asked, deadline: '2026-10-10T00:00:00.000Z' })).toBe(true);
    expect(requestPastDue({ ...asked, deadline: '2026-10-10T00:00:00.000Z', state: 'DONE' })).toBe(
      false,
    );
    expect(requestDetail({ ...asked, state: 'DONE', closedReason: 'CONFIRMED_BY_MAIL' })).toBe(
      'A newer mail confirmed it',
    );
  });

  it('shows an interview or assessment date when nothing is asked', () => {
    expect(
      scheduleLine({ interview: { date: 'Oct 12', time: '3:00 PM' }, assessmentDeadline: null }),
    ).toBe('Interview: Oct 12, 3:00 PM');
    expect(scheduleLine({ interview: null, assessmentDeadline: 'Friday' })).toBe(
      'Assessment due Friday',
    );
    expect(
      scheduleLine({ interview: { date: null, time: null }, assessmentDeadline: null }),
    ).toBeNull();
  });
});

describe('mail parts', () => {
  it('describes an attachment', () => {
    const file = { partId: '1', filename: 'JD.pdf', mimeType: 'application/pdf', size: 188_416 };
    expect(attachmentInfo(file)).toBe('PDF · 184 KB');
    expect(
      attachmentInfo({ ...file, filename: 'table.jpg', mimeType: 'image/jpeg', size: 1_258_291 }),
    ).toBe('Image · 1.2 MB');
    expect(
      attachmentInfo({ ...file, filename: 'notes.docx', mimeType: 'application/zip', size: 12 }),
    ).toBe('DOCX · 12 B');
    expect(fileSize(0)).toBe('0 B');
  });

  it("shows the characters behind Gmail's HTML entities", () => {
    expect(snippetText('I&#39;m free &amp; ready &lt;soon&gt; &#x1F600; &unknown;')).toBe(
      "I'm free & ready <soon> 😀 &unknown;",
    );
    expect(snippetText('&#99999999;')).toBe('&#99999999;');
  });

  it('lists what the AI read and leaves empty fields out', () => {
    expect(aiReading(makeConversationMail())).toEqual([
      { label: 'Type', parts: ['Interview'] },
      { label: 'Company', parts: ['Northwind Robotics'] },
      { label: 'Role', parts: ['Senior Platform Engineer'] },
      { label: 'Recruiter', parts: ['Priya Nair'] },
      { label: 'Interview', parts: ['First round', 'video'] },
      { label: 'Asked for', parts: ['Dates and times you are free next week'] },
      { label: 'Deadline', parts: ['Oct 13'] },
    ]);
  });

  it('keeps the parts of a value apart, so a line breaks only between them', () => {
    const rows = aiReading(
      makeConversationMail({
        recruiterEmail: 'priya.nair@northwind-robotics.example',
        interviewDate: 'Thursday, December 4, 2026',
        interviewTime: '3:00 PM to 3:45 PM IST',
      }),
    );
    expect(rows).toContainEqual({
      label: 'Recruiter',
      parts: ['Priya Nair', 'priya.nair@northwind-robotics.example'],
    });
    expect(rows).toContainEqual({
      label: 'Interview',
      parts: ['First round', 'video', 'Thursday, December 4, 2026', '3:00 PM to 3:45 PM IST'],
    });
  });

  it("shows a fake offer's warning and never the payment it asks for", () => {
    const rows = aiReading(
      makeConversationMail({ fakeOfferWarning: 'Asks you to pay Rs 8,500 to join' }),
    );
    expect(rows).toContainEqual({ label: 'Warning', parts: ['Asks you to pay Rs 8,500 to join'] });
    expect(rows.map((row) => row.label)).not.toContain('Asked for');
    expect(rows.map((row) => row.label)).not.toContain('Deadline');
  });
});

describe('a fake job offer', () => {
  it('stands in for "Needs action" only while its step is open', () => {
    const fake = makeConversation({ fakeOfferWarning: 'Asks you to pay a joining fee' });
    expect(fakeOfferStep(fake)).toBe(true);
    expect(fakeOfferStep({ ...fake, request: { ...fake.request!, state: 'DONE' } })).toBe(false);
    expect(fakeOfferStep({ ...fake, request: null })).toBe(false);
    expect(fakeOfferStep(makeConversation())).toBe(false);
  });
});

describe('the URL of the Mails page', () => {
  it('turns the search into API filters', () => {
    const search = mailsSearchSchema.parse({
      q: '  acme ',
      request: 'open',
      category: 'OFFER',
      application: 'none',
      unseen: true,
      sort: 'newest',
      offset: 20,
    });
    expect(filtersFromSearch(search)).toEqual({
      q: 'acme',
      request: 'open',
      category: 'OFFER',
      application: 'none',
      unseen: 'true',
      sort: 'newest',
    });
  });

  it('drops a value it does not know instead of failing', () => {
    expect(
      mailsSearchSchema.parse({ tab: 'spam', request: 'later', unseen: 'yes', offset: -5, q: 12 }),
    ).toEqual({});
  });
});

describe('a refused "Create application"', () => {
  const refused = (code: string, details?: unknown) =>
    new ApiError('Refused', 'http', 409, code, details);

  it('asks for the company, offers a choice, or says what happened', () => {
    expect(linkProblem(refused('COMPANY_REQUIRED'))).toEqual({ kind: 'company' });
    const candidates = [
      { id: '22222222-2222-4222-8222-222222222222', companyName: 'Acme', jobTitle: null },
    ];
    expect(linkProblem(refused('APPLICATION_CHOICE_REQUIRED', { candidates }))).toEqual({
      kind: 'choice',
      candidates,
    });
    expect(linkProblem(refused('APPLICATION_CHOICE_REQUIRED', { wrong: true })).kind).toBe(
      'message',
    );
    expect(linkProblem(refused('CONVERSATION_LINKED'))).toEqual({
      kind: 'message',
      text: 'This conversation already has an application.',
    });
    expect(linkProblem(new Error('offline'))).toEqual({
      kind: 'message',
      text: 'Could not create the application: offline',
    });
  });
});

describe('the mail frame', () => {
  it('allows no script and no network, and pictures only when asked', () => {
    const closed = mailFrameDocument('<p>Hello</p>', false);
    expect(closed).toContain("default-src 'none'; style-src 'unsafe-inline'; img-src data:\"");
    expect(closed).toContain('<base target="_blank">');
    expect(closed).toContain('<body><p>Hello</p></body>');
    expect(mailFrameDocument('<p>Hello</p>', true)).toContain('img-src https: data:"');
  });

  it('keeps the place of hidden pictures but shows nothing there, not a broken picture', () => {
    const hide = 'img:not([src^="data:"]){visibility:hidden}';
    const html =
      '<img src="https://media.example/icon.png" alt="Messaging icon"><img src="data:image/png;base64,AA==" alt="logo">';
    // Pictures inside the mail (data:) are not hidden; they load in any case.
    expect(mailFrameDocument(html, false)).toContain(hide);
    expect(mailFrameDocument(html, true)).not.toContain(hide);
  });

  it('shows a mail on the white page it was written for, or in the theme colours', () => {
    expect(mailFrameDocument('<p>Hello</p>', false)).toContain('color:#161616;background:#ffffff');
    const themed = mailFrameDocument('<p>Hello</p>', false, {
      text: '#f4f4f4',
      background: '#262626',
    });
    expect(themed).toContain('color:#f4f4f4;background:#262626;');
    expect(themed).toContain('a{color:inherit}');
    expect(themed).not.toContain('#ffffff');
  });

  it('notices a mail that sets colours of its own', () => {
    expect(setsOwnColors('<div style="background:#003a6d;color:#fff">Careers</div>')).toBe(true);
    expect(setsOwnColors('<table bgcolor="#ffffff"><tr><td>Hi</td></tr></table>')).toBe(true);
    expect(setsOwnColors('<font color="red">Hi</font>')).toBe(true);
    expect(setsOwnColors('<style>p { color: #333 }</style><p>Hi</p>')).toBe(true);
    expect(setsOwnColors('<div dir="ltr">Hi,<br>Thanks for applying.</div>')).toBe(false);
    expect(setsOwnColors('<p style="margin:0">The colour of the logo is blue.</p>')).toBe(false);
  });

  it('notices pictures that come from the internet', () => {
    expect(hasRemoteImages('<img alt="" src="https://track.example/p.gif">')).toBe(true);
    expect(hasRemoteImages('<img src="data:image/png;base64,AAAA">')).toBe(false);
    expect(hasRemoteImages('<p>No pictures</p>')).toBe(false);
  });
});
