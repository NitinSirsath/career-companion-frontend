import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KEEP_MINUTES,
  PASSWORD_RULES,
  SAMPLES,
  STORAGE_PREFIX,
  capOf,
  estimate,
  firstNumber,
  floorOf,
  freshSaved,
  groupsFor,
  needsPassword,
  planBlock,
  planText,
  passwordOk,
  readCounts,
  readFacts,
  roughTime,
  startPicks,
  storageKey,
} from '../../site/apply/plan/data';
import { fillParts } from '../../site/parts/index';

/** "What should I apply to today?" of NorthList Apply, northlist.site/apply/plan (owner, 25 Nov 2026). */
const site = (name: string) => readFileSync(resolve(__dirname, '../../site', name), 'utf8');
const link = (facts: object | string) =>
  `#${typeof facts === 'string' ? facts : JSON.stringify(facts)}`;

describe('the facts in the link', () => {
  it('reads the last plan, today’s counts and lower limits, as text or as numbers', () => {
    const facts = readFacts(
      link({
        last: 'linkedin 10, Naukri 2, workday: 1',
        today: { linkedin: 4 },
        limits: 'linkedin 15',
        careerPages: false,
        hours: 3,
      }),
    );
    expect(facts).toEqual({
      last: { linkedin: 10, naukri: 2, workday: 1 },
      today: { linkedin: 4 },
      limits: { linkedin: 15 },
      careerPages: false,
      hours: 3,
      passwordNeeded: false,
      setup: false,
    });
  });

  it('ignores what it cannot read, and never breaks the page', () => {
    expect(readCounts('linkedin ten, myspace 3, , indeed 5')).toEqual({ indeed: 5 });
    expect(readFacts('#{not json')).toEqual({
      last: {},
      today: {},
      limits: {},
      careerPages: true,
      hours: 4,
      passwordNeeded: false,
      setup: false,
    });
    expect(readFacts('')).toMatchObject({ last: {}, hours: 4 });
    expect(readFacts(link({ hours: 99 })).hours).toBe(4);
  });

  it('knows when the setup page opened it, and nothing else turns that on', () => {
    expect(readFacts(link({ setup: true })).setup).toBe(true);
    expect(readFacts(link({ setup: 'yes' })).setup).toBe(false);
  });

  it('reads a link the browser encoded', () => {
    const encoded = `#${encodeURIComponent(JSON.stringify({ last: 'linkedin 10' }))}`;
    expect(readFacts(encoded).last).toEqual({ linkedin: 10 });
  });

  it('leaves out career pages when profile.md has no addresses', () => {
    const keys = (careerPages: boolean) =>
      groupsFor(readFacts(link({ careerPages }))).flatMap((g) => g.items.map((i) => i.key));
    expect(keys(true)).toContain('company_direct');
    expect(keys(false)).not.toContain('company_direct');
    expect(keys(false)).toContain('discovery');
  });
});

describe('the limits', () => {
  const facts = readFacts(link({ limits: 'linkedin 15' }));
  it('never goes above a site’s daily maximum or a lower limit', () => {
    expect(capOf('naukri', {}, facts)).toBe(25);
    expect(capOf('workday', {}, facts)).toBe(5);
    expect(capOf('linkedin', {}, facts)).toBe(15);
  });
  it('lets career pages and web search share 10, and all sites 50', () => {
    expect(capOf('discovery', { company_direct: 6 }, facts)).toBe(4);
    expect(capOf('company_direct', { company_direct: 6 }, facts)).toBe(10);
    expect(capOf('indeed', { linkedin: 15, naukri: 25 }, facts)).toBe(10);
  });
  it('never lowers a site below what was already sent today', () => {
    const today = readFacts(link({ last: 'linkedin 10', today: 'linkedin 4' }));
    expect(floorOf('linkedin', today)).toBe(4);
    expect(floorOf('naukri', today)).toBe(1);
  });
});

describe('where the page starts', () => {
  it('starts from the last plan, kept inside today’s limits', () => {
    const facts = readFacts(
      link({ last: 'linkedin 30, workday 9, naukri 2', limits: 'linkedin 15' }),
    );
    expect(startPicks(facts)).toEqual({ linkedin: 15, workday: 5, naukri: 2 });
  });
  it('keeps a site with jobs sent today, even when it was not in the last plan', () => {
    const facts = readFacts(link({ last: 'naukri 2', today: 'linkedin 3' }));
    expect(startPicks(facts)).toEqual({ naukri: 2, linkedin: 3 });
  });
  it('starts empty on the first run', () => {
    expect(startPicks(readFacts(''))).toEqual({});
  });
  it('gives a newly picked site its last number, else 10 for quick apply and 2 for company sites', () => {
    const facts = readFacts(link({ last: 'indeed 7' }));
    expect(firstNumber('indeed', {}, facts)).toBe(7);
    expect(firstNumber('naukri', {}, facts)).toBe(10);
    expect(firstNumber('workday', {}, facts)).toBe(2);
    expect(firstNumber('discovery', { company_direct: 10 }, facts)).toBe(0);
  });
});

describe('picks kept for one start only', () => {
  const now = Date.UTC(2026, 11, 1, 17, 30);
  const kept = (minutesAgo: number, extra: object = {}) =>
    JSON.stringify({
      picks: { linkedin: 2, naukri: 2 },
      done: true,
      at: now - minutesAgo * 60_000,
      ...extra,
    });

  it('finds this start’s picks and its Done again when the page opens again soon', () => {
    expect(freshSaved(kept(0), now)).toEqual({
      picks: { linkedin: 2, naukri: 2 },
      done: true,
      at: now,
    });
    expect(freshSaved(kept(KEEP_MINUTES), now)?.done).toBe(true);
  });

  it('opens fresh for a later start: never an old “Your plan is set”', () => {
    expect(freshSaved(kept(KEEP_MINUTES + 1), now)).toBeNull();
    expect(freshSaved(kept(60 * 24), now)).toBeNull();
    // kept before this fix, with no time: from an earlier start
    expect(freshSaved(JSON.stringify({ picks: { linkedin: 2 }, done: true }), now)).toBeNull();
  });

  it('ignores what it cannot read', () => {
    expect(freshSaved(null, now)).toBeNull();
    expect(freshSaved('{not json', now)).toBeNull();
    expect(freshSaved(kept(-5), now)).toBeNull();
    expect(freshSaved(kept(1, { picks: 'linkedin 2, myspace 3' }), now)?.picks).toEqual({
      linkedin: 2,
    });
  });

  it('keeps the picks under one key per set of facts', () => {
    const facts = readFacts(link({ last: 'linkedin 7', careerPages: false, hours: 4 }));
    expect(storageKey(facts)).toBe(`${STORAGE_PREFIX}linkedin 7|`);
  });

  it('saves the time with the picks, and clears what an earlier start left', () => {
    const page = site('apply/plan/plan.ts');
    expect(page).toContain('JSON.stringify({ picks, done, at: Date.now() })');
    expect(page).toMatch(/startsWith\(STORAGE_PREFIX\)[\s\S]*?localStorage\.removeItem\(key\)/);
  });
});

describe('the plan the AI reads back', () => {
  it('writes the plan in the run order the user set, with the plan item names of the chat', () => {
    const picks = { workday: 2, linkedin: 10, the_reliable_jobs: 1, myspace: 3, naukri: 0 };
    expect(planText(picks)).toBe('workday 2, linkedin 10, the_reliable_jobs 1');
    expect(planBlock(picks)).toBe(
      'BEGIN NORTHLIST PLAN\nworkday 2, linkedin 10, the_reliable_jobs 1\nEND NORTHLIST PLAN',
    );
  });
  it('starts in the last plan’s order', () => {
    expect(planText(startPicks(readFacts(link({ last: 'workday 2, linkedin 10' }))))).toBe(
      'workday 2, linkedin 10',
    );
  });
  it('guesses the time of what is left, and says when it is longer than the session', () => {
    const facts = readFacts(link({ today: 'linkedin 4', hours: 1 }));
    expect(estimate({ linkedin: 10, workday: 3 }, facts)).toEqual({
      jobs: 13,
      left: 9,
      minutes: 48,
      tooLong: false,
    });
    expect(estimate({ linkedin: 20 }, facts).tooLong).toBe(true);
    expect(roughTime(48)).toBe('50 min');
    expect(roughTime(72)).toBe('1 h 10 min');
    expect(roughTime(1)).toBe('5 min');
    expect(roughTime(120)).toBe('2 h');
  });
});

describe('the one password for company sites', () => {
  const facts = readFacts(
    link({
      last: 'linkedin 10',
      passwordNeeded: true,
      email: 'asha@example.com',
    }) /* an email in the link is ignored */,
  );
  it('is asked only when none is saved and a company site is picked', () => {
    expect(facts.passwordNeeded).toBe(true);
    expect(facts).not.toHaveProperty('email');
    expect(needsPassword({ linkedin: 10 }, facts)).toBe(false);
    for (const key of ['workday', 'company_direct', 'discovery', 'teksystems'])
      expect(needsPassword({ linkedin: 10, [key]: 2 }, facts), key).toBe(true);
    expect(needsPassword({ workday: 2 }, readFacts(link({ last: 'workday 2' })))).toBe(false);
    expect(readFacts(link({ passwordNeeded: 'yes' })).passwordNeeded).toBe(false);
  });
  it('needs the four things of instructions/setup.md, section 4', () => {
    expect(PASSWORD_RULES.map(([, label]) => label)).toEqual([
      '8 or more characters',
      'A capital letter',
      'A number',
      'A symbol, like ! or #',
    ]);
    expect(passwordOk('Asha2026!')).toBe(true);
    expect(passwordOk('Asha2026')).toBe(false);
    expect(passwordOk('asha2026!')).toBe(false);
    expect(passwordOk('Ashaaaa!')).toBe(false);
    expect(passwordOk('As2026!')).toBe(false);
    expect(passwordOk('Asha 2026 x')).toBe(true);
  });
  it('is never kept in the browser, and the AI reads it from a hidden block', () => {
    const page = site('apply/plan/plan.ts');
    expect(page).toContain('JSON.stringify({ picks, done, at: Date.now() })');
    expect(page).not.toMatch(/localStorage\.setItem\([^)]*password/);
    expect(page).toContain(
      '<pre class="vh">BEGIN NORTHLIST PASSWORD\\n${esc(password)}\\nEND NORTHLIST PASSWORD</pre>',
    );
    expect(page).toContain('autocomplete="new-password"');
    // A plan saved as Done that needed the password opens again without Done: the password is gone
    expect(page).toContain('done = saved.done && !needsPassword(saved.picks, facts);');
    expect(SAMPLES.password).toMatchObject({ passwordNeeded: true });
  });
});

describe('page first, chat second', () => {
  const page = site('apply/plan/plan.ts');
  it('sets the run order with up and down, never in the chat', () => {
    expect(page).toContain('<h2>Run order<small>Top runs first</small></h2>');
    expect(page).toContain('aria-label="Move ${name} up"');
    expect(page).not.toContain('Write the plan in the chat');
  });
  it('lets the user change the plan on the page until the run starts', () => {
    expect(page).toContain('id="change">Change plan</button>');
    expect(page).not.toContain('Write the new plan in the chat');
  });
});

describe('the pages', () => {
  it('shows the “Your turn” bar, and the large ask to type done once the plan is set', () => {
    const page = site('apply/plan/plan.ts');
    expect(page).toContain(
      'drawTurn(`Pick today’s sites and press Start. Then type ${DONE_KEY} in your AI chat.`)',
    );
    expect(page).toContain('${handoff(`Type <b>done</b> in your AI chat.');
    expect(page).not.toContain('It is reading this plan now');
    expect(page).not.toContain('shows the check before the run starts');
    const html = site('apply/plan/index.html');
    expect(html).toContain('<div class="turn-slot" id="turn"></div>');
    expect(html).toContain('/styles/apply-turn.css');
  });

  it('puts the setup answers with the plan only when the setup page opened it', () => {
    const page = site('apply/plan/plan.ts');
    expect(page).toContain('if (!facts.setup) return');
    expect(page).toContain('kept.step !== SETUP_DONE || kept.finish?.length');
    expect(page).toContain('${SETUP_ANSWERS ? `<pre class="pl-readback pl-setup">');
  });

  it('shows the password as a real box, with its rules under it', () => {
    const page = site('apply/plan/plan.ts');
    expect(page.indexOf('class="pl-pass-in"')).toBeLessThan(page.indexOf('class="pl-rules"'));
    expect(site('styles/apply-plan.css')).toContain(
      '.pl-pass-in { display: flex; align-items: center; gap: 8px; height: 48px;',
    );
  });

  it('lists what to do before Start, so the chat needs no `ready`'', () => {
    const page = site('apply/plan/plan.ts');
    expect(page).toContain('<h2>Before you press Start<small>For a smooth run</small></h2>');
    expect(page).toContain('choose <b>Always allow</b>');
  });

  it('builds the plan page with the site and keeps it out of search', () => {
    expect(site('../vite.site.config.ts')).toContain("'apply/plan/index'");
    const html = site('apply/plan/index.html');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain('/apply/plan/plan.ts');
  });

  it('shows the NorthList logo, not a letter, on every NorthList Apply page', () => {
    for (const page of [
      'apply/setup/index.html',
      'apply/run/index.html',
      'apply/plan/index.html',
    ]) {
      const html = fillParts(site(page));
      expect(html, page).not.toContain('logo-mark');
      expect(html, page).toMatch(
        /<a class="logo" href="\/"><span class="wm"[^>]*aria-label="NorthList"/,
      );
      expect(html, page).toContain('<span class="logo-app">Apply</span>');
      expect(html, page).toContain('/styles/apply-logo.css');
    }
  });
});
