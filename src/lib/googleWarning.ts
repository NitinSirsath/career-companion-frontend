import type { AppMode } from '../contracts/appMode';

/**
 * NorthList's Google app is published but not verified yet, so Google first shows "Google hasn't
 * verified this app". Every button that leaves for Google's Gmail screen first opens two steps
 * (owner, 18 Dec 2026): why Google warns, in the owner's own words, and what to tap there.
 */
export const GOOGLE_STEPS = {
  why: {
    title: 'Google will show a warning',
    sub: 'NorthList is not verified by Google yet. Here is why, from the person who builds it.',
    /** The picture: how far Google's review is. */
    review: {
      title: "Google's review of NorthList",
      rows: [
        { kind: 'done', label: 'App published', value: 'Done' },
        { kind: 'now', label: 'Outside security check', value: '$700+ · not yet' },
        { kind: 'later', label: 'Verified by Google', value: 'After the check' },
      ],
    },
    reason: [
      "Google asks every app that reads Gmail to pass a security check by an outside lab (CASA). The lab charges more than $700 for it, and I can't afford that right now.",
      'As soon as NorthList has some users who like it, I will buy the check. Then the warning goes away.',
    ],
    next: 'Next',
  },
  taps: {
    title: "Two taps on Google's screen",
    sub: 'Google shows the same warning for every app it has not checked yet.',
    steps: ['Tap Advanced, at the bottom left.', 'Tap “Go to NorthList (unsafe)”.'],
    after: 'Then allow what NorthList asks for. Google brings you back here.',
    back: 'Back',
    go: 'Continue to Google',
  },
} as const;

export type ReviewRowKind = (typeof GOOGLE_STEPS.why.review.rows)[number]['kind'];

/** Google's own words on its screen, as the picture of it shows them. */
export const GOOGLE_SCREEN = {
  address: 'accounts.google.com',
  title: 'Google hasn’t verified this app',
  advanced: 'Advanced',
  safety: 'Back to safety',
  go: 'Go to NorthList (unsafe)',
} as const;

/** The core list (owner, 18 Dec 2026): early users join with one button; the owner writes to them. */
export const CORE_LIST = {
  title: 'The core list',
  text: 'Using NorthList now is how you support it. Core members come first: whatever you need or ask for.',
  join: 'Join the core list',
  joined: 'You are on the core list.',
  leave: 'Leave',
  problem: 'That did not work. Try again.',
} as const;

/** Where the owner writes to a member: the address they signed in with. */
export function coreListReach(email: string | null | undefined, member: boolean): string {
  const where = email ? ` at ${email}` : '';
  return member ? `I will write to you${where} myself.` : `I would write to you${where} myself.`;
}

/**
 * True where a Gmail button really leaves for Google: outside dev mode and for no test account,
 * whose mailbox is the mail sandbox with no Google screen. False until the backend has answered
 * both.
 */
export function showsGoogleWarning(
  mode: AppMode | undefined,
  testAccount: boolean | undefined,
): boolean {
  return mode === 'prod' && testAccount === false;
}
