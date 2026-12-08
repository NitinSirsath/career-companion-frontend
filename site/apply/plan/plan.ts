/*
 * "What should I apply to today?", northlist.site/apply/plan (owner, 25 Nov 2026; mock
 * APPLY-TASKS-mock/plan.html). NorthList Apply's AI opens it at `start` (instructions/plan_page.md) in
 * place of the chat question: the user taps sites and numbers, presses Start, and the AI reads the plan
 * back from this page's text. Nothing is sent anywhere. Light by default, with the setup page's switch.
 * Page first (owner, 1 Dec 2026): the user sets the run order here, can change the plan until `ready`, and
 * gives the one portal password here when company sites are picked and none is saved yet. The password
 * stays in this page's memory only, never in the browser's storage.
 */
import { icon } from '../setup/views.ts';
import { DONE as SETUP_DONE, SETUP_KEY, answers, keptFresh, newState, type State } from '../setup/data.ts';
import { DONE_KEY, handoff, turnBar, wireCopy } from '../turn.ts';
import {
  SAMPLES,
  STORAGE_PREFIX,
  capOf,
  estimate,
  firstNumber,
  floorOf,
  freshSaved,
  groupsFor,
  itemName,
  needsPassword,
  PASSWORD_RULES,
  passwordOk,
  planBlock,
  planText,
  planWords,
  readFacts,
  roughTime,
  startPicks,
  storageKey,
  type Counts,
  type Facts,
  type Item,
} from './data.ts';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const params = new URLSearchParams(location.search);
const THEME_KEY = 'nl-apply-theme';
const ARROW = (d: 'up' | 'down') =>
  `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d === 'up' ? 'M6 9.5v-7M3 5.5l3-3 3 3' : 'M6 2.5v7M3 6.5l3 3 3-3'}"/></svg>`;
const TICK =
  '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 6.2 2.4 2.3 4.6-5"/></svg>';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function factsOfPage(): Facts {
  const demo = params.get('demo');
  if (location.hash.length > 1 || demo === null) return readFacts(location.hash);
  return readFacts(`#${JSON.stringify(SAMPLES[demo] ?? SAMPLES.last)}`);
}

const facts = factsOfPage();

/** Right after a first setup, the setup answers go with the plan, so one `done` saves both (owner, 8 Dec 2026). */
function setupAnswers(): string {
  if (!facts.setup) return '';
  try {
    const kept = JSON.parse(localStorage.getItem(SETUP_KEY) ?? 'null') as (State & { at?: unknown }) | null;
    if (!kept || kept.step !== SETUP_DONE || kept.finish?.length || !keptFresh(kept.at, true, Date.now())) return '';
    return answers({ ...newState(), ...kept });
  } catch {
    return '';
  }
}
const SETUP_ANSWERS = setupAnswers();
const KEY = storageKey(facts);
let picks: Counts = startPicks(facts);
let done = false;
let shown = false;
/** The portal password lives only in this page's memory, never in localStorage. */
let password = '';
let passTouched = false;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ picks, done, at: Date.now() }));
  } catch {
    /* not kept on this computer */
  }
}
/** This start's picks, if the page was opened again within one start; older ones are cleared. */
function restore() {
  try {
    const now = Date.now();
    for (const key of Object.keys(localStorage))
      if (key.startsWith(STORAGE_PREFIX) && !freshSaved(localStorage.getItem(key), now))
        localStorage.removeItem(key);
    const saved = freshSaved(localStorage.getItem(KEY), now);
    if (!saved) return;
    picks = saved.picks;
    // A plan that needed the password is not Done again: the password was never kept.
    done = saved.done && !needsPassword(saved.picks, facts);
  } catch {
    /* start from the last plan */
  }
}

/* ── The plan ───────────────────────────────────────── */
function lead(): string {
  const today = Object.keys(facts.today);
  if (today.length) {
    const parts = Object.entries(facts.last).map(
      ([key, n]) => `${itemName(key)} ${facts.today[key] ?? 0} of ${n}`,
    );
    return `Today so far: <b>${esc(parts.join(', '))}</b>. Keep the plan to go on, or change it. The numbers are for all of today.`;
  }
  if (Object.keys(facts.last).length)
    return `Last time: <b>${esc(planWords(facts.last))}</b>. Tap a site to add or remove it, and set how many jobs.`;
  return 'Tap the sites you want and set how many jobs on each. You can change it every time you start.';
}

function row(item: Item): string {
  const n = picks[item.key] ?? 0;
  const on = n > 0;
  const sent = facts.today[item.key] ?? 0;
  const cap = capOf(item.key, picks, facts);
  const max = Math.min(item.max, facts.limits[item.key] ?? item.max);
  const notes = [
    sent ? `${sent} sent today` : '',
    item.key === 'company_direct' ? 'shares 10 with web search' : '',
    item.key === 'discovery' && facts.careerPages ? 'shares 10 with your career pages' : '',
  ].filter(Boolean);
  const locked = on && sent > 0;
  return `<li>
    <button type="button" class="pick" data-k="${item.key}" aria-pressed="${on}"${locked ? ' aria-disabled="true"' : ''}>
      <span class="box">${TICK}</span>
      <span class="nm"><b>${esc(item.name)}</b>${notes.length ? `<small>${notes.join(' · ')}</small>` : ''}</span>
    </button>
    <span class="stepper"${on ? '' : ' data-off'} role="group" aria-label="${esc(item.name)} jobs">
      <button type="button" data-k="${item.key}" data-d="-1" aria-label="One less" ${on && n > floorOf(item.key, facts) ? '' : 'disabled'}>−</button>
      <output data-out="${item.key}">${n}</output>
      <button type="button" data-k="${item.key}" data-d="1" aria-label="One more" ${on && n < cap ? '' : 'disabled'}>+</button>
    </span>
    <span class="cap">up to ${max}</span>
  </li>`;
}

function renderTotal() {
  const est = estimate(picks, facts);
  const total = $('#total');
  if (!total) return;
  if (!est.jobs) total.innerHTML = '<b>No sites yet</b><small>Tap a site to add it.</small>';
  else {
    const count = Object.keys(facts.today).length
      ? `${est.left} left of ${est.jobs}`
      : `${est.jobs} ${est.jobs === 1 ? 'job' : 'jobs'}`;
    total.innerHTML = `<b>${count} · about ${roughTime(est.minutes)}</b>${
      est.tooLong
        ? `<small class="warn">More than your ${facts.hours}-hour session. What is left waits for your next start.</small>`
        : '<small>A rough guess. Real times show in NorthList after the run.</small>'
    }`;
  }
  const go = $<HTMLButtonElement>('#go');
  const passMissing = needsPassword(picks, facts) && !passwordOk(password);
  if (go) go.disabled = !est.jobs || passMissing;
  if (passMissing && est.jobs && total) total.querySelector('small')!.textContent = 'Add the password for company sites to start.';
  const reset = $('#reset');
  if (reset) reset.hidden = !Object.keys(facts.last).length || planText(picks) === planText(startPicks(facts));
}

function renderPlan() {
  document.title = 'Today’s plan · NorthList Apply';
  drawTurn(`Pick today’s sites and press Start. Then type ${DONE_KEY} in your AI chat.`);
  $('#foot')!.hidden = false;
  // Only the first paint slides in: a tap must not replay it.
  $('#main')!.innerHTML = `<div class="${shown ? '' : 'pl-enter'}">
    <h1>What should I apply to today?</h1>
    <p class="lead">${lead()}</p>
    ${groupsFor(facts)
      .map(
        (g) =>
          `<section class="pl-group"><h2>${g.title}<small>${g.hint}</small></h2><ul class="rows">${g.items.map(row).join('')}</ul></section>`,
      )
      .join('')}
    ${orderSection()}
    ${passSection()}
    <section class="pl-group pl-before"><h2>Before you press Start<small>For a smooth run</small></h2>
      <ul class="pl-tips">
        <li>Keep the laptop charging, and turn off sleep for the run.</li>
        <li>Stay for the first job or two. When your AI app asks to allow something, choose <b>Always allow</b>.</li>
        <li>Your AI uses its own browser. A site that needs your sign-in opens for you first.</li>
      </ul></section>
  </div>`;
  shown = true;
  const input = $<HTMLInputElement>('#portal-pass');
  if (input) input.value = password;
  drawRules();
  renderTotal();
}

/* ── Run order, set with up and down (owner, 1 Dec 2026) ── */
function orderSection(): string {
  const keys = Object.keys(picks).filter((k) => (picks[k] ?? 0) > 0);
  if (keys.length < 2) return '';
  const row = (k: string, i: number) => {
    const name = esc(itemName(k));
    return `<li><span class="nm"><b><span class="pl-n">${i + 1}</span>${name}</b></span>
      <span class="pl-mv" role="group" aria-label="${name} in the order">
        <button type="button" data-move="${k}" data-d="-1" aria-label="Move ${name} up" ${i ? '' : 'disabled'}>${ARROW('up')}</button>
        <button type="button" data-move="${k}" data-d="1" aria-label="Move ${name} down" ${i < keys.length - 1 ? '' : 'disabled'}>${ARROW('down')}</button>
      </span></li>`;
  };
  return `<section class="pl-group pl-order"><h2>Run order<small>Top runs first</small></h2><ol class="rows">${keys.map(row).join('')}</ol></section>`;
}
function move(key: string, by: number) {
  const keys = Object.keys(picks);
  const i = keys.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= keys.length) return false;
  [keys[i], keys[j]] = [keys[j], keys[i]];
  picks = Object.fromEntries(keys.map((k) => [k, picks[k]]));
  return true;
}

/* ── One password for company sites, only when none is saved yet ── */
function passSection(): string {
  if (!needsPassword(picks, facts)) return '';
  return `<section class="pl-group pl-pass"><h2>One password for company sites<small>Asked once</small></h2>
    <p class="pl-pass-lead">Workday and company career sites need an account for each company. Your AI makes them with your email and this password.</p>
    <div class="pl-pass-field">
      <label for="portal-pass">Password for company sites</label>
      <div class="pl-pass-in"><input class="field" type="password" id="portal-pass" name="portal-pass" autocomplete="new-password" spellcheck="false" placeholder="Type a password" aria-describedby="pass-rules pass-note"><button type="button" class="link" id="show-pass" aria-pressed="false">Show</button></div>
      <ul class="pl-rules" id="pass-rules">${PASSWORD_RULES.map(([id, label]) => `<li data-rule="${id}">${TICK}<span>${label}</span></li>`).join('')}</ul>
      <p class="pl-pass-error" id="pass-error" hidden></p>
    </div>
    <p class="note" id="pass-note">Not the password of your email or LinkedIn. This page keeps it only until your AI saves it on your computer.</p></section>`;
}
function showPassword() {
  const input = $<HTMLInputElement>('#portal-pass');
  const b = $('#show-pass');
  if (!input || !b) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.textContent = show ? 'Hide' : 'Show';
  b.setAttribute('aria-pressed', String(show));
}
/** Up or down tapped: the list is drawn again, focus stays on that site's buttons, and the new place is said once. */
function moveTapped(k: string, d: string) {
  if (!move(k, Number(d))) return;
  save();
  renderPlan();
  const keys = Object.keys(picks);
  announce(`${itemName(k)} is now number ${keys.indexOf(k) + 1} of ${keys.length}.`);
  const same = $<HTMLButtonElement>(`[data-move="${k}"][data-d="${d}"]`);
  (same && !same.disabled ? same : $<HTMLButtonElement>(`[data-move="${k}"]:not([disabled])`))?.focus();
}
function drawRules() {
  for (const [id, , re] of PASSWORD_RULES) $(`[data-rule="${id}"]`)?.classList.toggle('ok', re.test(password));
  const err = $('#pass-error');
  if (!err) return;
  const missing = PASSWORD_RULES.filter(([, , re]) => !re.test(password)).map(([, label]) => label.toLowerCase().replace(/, like.*$/, ''));
  const bad = passTouched && password !== '' && missing.length > 0;
  err.hidden = !bad;
  err.textContent = bad ? `Error: the password still needs ${missing.join(', ')}.` : '';
  $('#portal-pass')?.setAttribute('aria-invalid', String(bad));
}

/* ── Done: the plan the AI reads back ───────────────── */
function renderDone() {
  const text = planText(picks);
  document.title = `Done · ${text}`;
  drawTurn(`Type ${DONE_KEY} in your AI chat.`);
  $('#foot')!.hidden = true;
  const lines = Object.entries(picks)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => {
      const sent = facts.today[key] ?? 0;
      return `<span>${esc(itemName(key))} ${n}${sent ? ` <small>(${sent} already sent)</small>` : ''}</span>`;
    });
  const saves = SETUP_ANSWERS ? 'saves your setup and this plan' : 'reads this plan';
  $('#main')!.innerHTML = `<div class="pl-enter pl-done">
    <h1 class="vh" tabindex="-1">Your plan is set</h1>
    ${handoff(`Type <b>done</b> in your AI chat. Your AI ${saves} and starts the run. A site that needs your sign-in opens for you first.`)}
    <p class="pl-plan">${lines.join('')}</p>
    ${needsPassword(picks, facts) ? '<p class="lead">Company sites: <b>your password is set</b>. Your AI saves it on your computer.</p>' : ''}
    <p class="pl-change"><button type="button" class="btn quiet-btn" id="change">Change plan</button><small>You can change it until you type done.</small></p>
    <p class="pl-readback-label">For your AI app</p>
    <pre class="pl-readback">${esc(planBlock(picks))}</pre>
    ${SETUP_ANSWERS ? `<pre class="pl-readback pl-setup">${esc(SETUP_ANSWERS)}</pre>` : ''}
    ${needsPassword(picks, facts) ? `<pre class="vh">BEGIN NORTHLIST PASSWORD\n${esc(password)}\nEND NORTHLIST PASSWORD</pre>` : ''}
  </div>`;
  $('#main h1')?.focus();
}

function render() {
  if (done) renderDone();
  else renderPlan();
}

/** The "Your turn" bar (site/apply/turn.ts): drawn again only when its words change. */
let turnShown = '';
function drawTurn(text: string) {
  const slot = $('#turn');
  if (!slot || text === turnShown) return;
  turnShown = text;
  slot.innerHTML = turnBar(text);
}

/* ── Taps ───────────────────────────────────────────── */
function toggle(key: string) {
  if ((picks[key] ?? 0) > 0) {
    if (facts.today[key]) return; // jobs already sent today stay in the plan
    picks = Object.fromEntries(Object.entries(picks).filter(([k]) => k !== key));
  } else {
    const n = firstNumber(key, picks, facts);
    if (n <= 0) return;
    picks = { ...picks, [key]: n }; // a new pick runs last; the run order list moves it
  }
}
function step(key: string, by: number) {
  const next = (picks[key] ?? 0) + by;
  if (next < floorOf(key, facts) || next > capOf(key, picks, facts)) return false;
  picks = { ...picks, [key]: next };
  return true;
}

/** + or − tapped: the number ticks, and focus stays on that button while it can still be used. */
function stepTapped(k: string, d: string) {
  if (!step(k, Number(d))) return;
  save();
  renderPlan();
  $(`[data-out="${k}"]`)?.classList.add('tick');
  const again = $<HTMLButtonElement>(`.stepper button[data-k="${k}"][data-d="${d}"]`);
  (again && !again.disabled ? again : $(`.pick[data-k="${k}"]`))?.focus();
}

function wire() {
  $('#main')!.addEventListener('click', (e) => {
    if (done) return;
    const target = e.target as HTMLElement;
    const pick = target.closest<HTMLElement>('.pick');
    const stepper = target.closest<HTMLButtonElement>('.stepper button');
    const mover = target.closest<HTMLButtonElement>('[data-move]');
    if (target.closest('#show-pass')) return showPassword();
    if (mover?.dataset.move) return moveTapped(mover.dataset.move, mover.dataset.d ?? '0');
    if (pick?.dataset.k) {
      toggle(pick.dataset.k);
      save();
      renderPlan();
      $(`.pick[data-k="${pick.dataset.k}"]`)?.focus();
    } else if (stepper?.dataset.k) stepTapped(stepper.dataset.k, stepper.dataset.d ?? '0');
  });
  $('#main')!.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'portal-pass') return;
    password = t.value;
    drawRules();
    renderTotal();
  });
  $('#main')!.addEventListener('focusout', (e) => {
    if ((e.target as HTMLElement).id !== 'portal-pass') return;
    passTouched = true;
    drawRules();
  });
  $('#main')!.addEventListener('click', (e) => {
    if (!done || !(e.target as HTMLElement).closest('#change')) return;
    done = false;
    save();
    renderPlan();
    window.scrollTo(0, 0);
  });
  $('#reset')!.addEventListener('click', () => {
    picks = startPicks(facts);
    save();
    renderPlan();
  });
  $('#go')!.addEventListener('click', () => {
    if (!planText(picks)) return;
    done = true;
    save();
    renderDone();
    window.scrollTo(0, 0);
  });
}

/** One polite status line for the page, already in the page before its text changes. */
const status = document.createElement('p');
status.className = 'vh';
status.setAttribute('role', 'status');
document.body.append(status);
function announce(text: string) {
  status.textContent = text;
}

/* ── Light / dark: light by default, as the setup page ── */
function drawTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const b = $('#theme');
  if (!b) return;
  b.innerHTML = icon(dark ? 'sun' : 'moon');
  b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
function wireTheme() {
  $('#theme')?.addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme !== 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      /* not remembered */
    }
    drawTheme();
  });
  drawTheme();
}

if (params.has('fresh'))
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing kept */
  }
restore();
wire();
wireCopy($('#main')!);
wireTheme();
render();
