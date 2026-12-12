import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_DATA_SENT_SUMMARY } from '../contracts/aiCatalog';
import { FREE_AI_FACTS } from '../lib/freeAI';

/** The privacy policy on the product site, and what the app shows before AI consent. */
const policy = readFileSync(resolve(__dirname, '../../site/public/privacy.html'), 'utf8');
const yourData = readFileSync(resolve(__dirname, '../../site/privacy/index.html'), 'utf8');
const freeAIText = FREE_AI_FACTS.find((fact) => fact.term === 'What is sent')!.text;

describe('what a reply draft sends', () => {
  it('is named in full in the privacy policy and in both texts shown before AI consent', () => {
    const draft =
      'any hint you type or reply choice you click, the reply you ask it to improve, the names of the files you attach, and your first name';
    for (const text of [policy, AI_DATA_SENT_SUMMARY, freeAIText]) expect(text).toContain(draft);
    expect(policy).toContain(
      'Your first name also goes to the AI when you ask it to write a reply, so the draft can end with your name.',
    );
  });
});

describe('files on a reply (owner, 11 Dec 2026)', () => {
  it('are named everywhere: only their names go to the AI, and the files are not kept', () => {
    for (const text of [AI_DATA_SENT_SUMMARY, freeAIText])
      expect(text).toContain('your own replies in it and the names of the files on them');
    for (const text of [AI_DATA_SENT_SUMMARY, freeAIText])
      expect(text).toContain('File contents are never sent.');
    for (const page of [policy, yourData]) {
      expect(page).toContain('and the names of the files on it');
      expect(page).toContain('Never the files themselves.');
      expect(page).toContain("go through NorthList's server straight to Gmail");
    }
    expect(policy).toContain('NorthList keeps neither the files nor their names.');
    expect(policy).toContain('it also looks for the files in your last 20 sent mails');
  });
});

describe('what a Reanalyze sends (owner, 19 Nov 2026)', () => {
  it('is named in the privacy policy, the Your data page and both texts shown before AI consent', () => {
    for (const text of [AI_DATA_SENT_SUMMARY, freeAIText])
      expect(text).toContain(
        'When you ask to reanalyze a conversation, the same again for its job mails and your replies in it.',
      );
    expect(policy).toContain(
      'When you ask to reanalyze a conversation: the same again for its job mails and your replies in it, with the same limits.',
    );
    expect(yourData).toContain('You ask to reanalyze a conversation');
  });
});

describe('the connected Gmail address', () => {
  it('is named in the privacy policy, also that it stays after a disconnect', () => {
    expect(policy).toContain('NorthList also keeps the address of the Gmail account you connect');
    expect(policy).toContain('It keeps the address after you disconnect too');
  });
});

describe('the two yes/no notes kept for a job mail (owner, 26 Nov 2026)', () => {
  it('are named on the privacy policy and the Your data page, with what NorthList keeps', () => {
    const notes =
      'whether the mail was sent to many people as a mailing, and whether it says not to reply';
    expect(policy).toContain(`It also keeps two yes/no notes that it makes itself: ${notes}.`);
    expect(yourData).toContain('<b>Two yes/no notes</b>');
    expect(yourData.toLowerCase()).toContain(notes);
    // With the kept things, not with what goes to the AI: nothing new is sent.
    for (const page of [policy, yourData])
      expect(page.indexOf('yes/no notes')).toBeGreaterThan(page.indexOf('What NorthList keeps'));
  });
});

describe('what NorthList keeps from the automation', () => {
  it('is named in full on the privacy policy and the Your data page', () => {
    for (const page of [policy, yourData]) {
      expect(page).toContain(
        'where the job was found, the link and address of the page where it applied',
      );
      expect(page).toContain(
        'whether it skipped the job or left it for you, why (up to 1,000 characters)',
      );
      expect(page).toContain('their first 12 characters, so you can tell them apart');
      expect(page).toContain('Revoke an automation token');
      expect(page).toContain('what your automation reported for it');
      expect(page).toContain("can't be deleted one by one. They stay until you delete everything.");
      expect(page).not.toContain('Automation tokens are stored only as a fingerprint');
      expect(page).not.toContain('Remove an automation token');
    }
  });
});

describe('the Dashboard', () => {
  it('sends nothing to the AI, and the daily count of mails checked is named on both pages', () => {
    for (const page of [policy, yourData])
      expect(page).not.toMatch(/Dashboard tip|tip on your Dashboard/);
    expect(policy).toMatch(/how many inbox mails/i);
    expect(yourData).toMatch(/inbox mails checked each day/i);
    expect(policy).toContain('only the number, no mail details, until you delete your account');
    expect(yourData).toMatch(
      /only the number, no mail details. Kept until you delete your account/i,
    );
  });
});
