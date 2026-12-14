import type { AdminAccount, AdminOverview } from '../contracts/admin';
import { accountsWord, count, mailsWord } from './admin';
import { clock } from './aiLabels';
import { isFreeAI } from './freeAI';

// The owner's AI controls on the Admin page (owner, 13 Dec 2026): the free AI's state with Try
// free AI now and its switch, and the mails that wait for the AI.

export type FreeAITone = 'ok' | 'yellow' | 'red' | 'grey';

export interface FreeAIStatus {
  label: string;
  detail: string;
  tone: FreeAITone;
  /** Try free AI now is offered: the free AI is on and paused. */
  canRetry: boolean;
  /** What the switch does; null while the server has the free AI off. */
  switchTo: 'off' | 'on' | null;
}

/** The free AI in a word and a sentence: off on the server, switched off, paused or on. */
export function freeAIStatus(overview: AdminOverview): FreeAIStatus {
  const { onServer, switchedOff } = overview.freeAI;
  if (!onServer)
    return {
      label: 'Off on the server',
      detail:
        'FREE_AI_ENABLED is false or FREE_AI_OPENROUTER_KEY is not set on the server. The switch here cannot turn it on.',
      tone: 'grey',
      canRetry: false,
      switchTo: null,
    };
  if (switchedOff)
    return {
      label: 'Switched off',
      detail: 'Its users’ mails wait, and new users cannot pick it, until you turn it on.',
      tone: 'yellow',
      canRetry: false,
      switchTo: 'on',
    };
  const last = overview.freeAIPauses.reduce<string | null>(
    (latest, pause) => (latest && latest >= pause.resumesAt ? latest : pause.resumesAt),
    null,
  );
  if (last)
    return {
      label: 'Paused for everyone',
      detail: `It tries again by itself at ${clock(last)}. Right after a top-up, try it now.`,
      tone: 'red',
      canRetry: true,
      switchTo: 'off',
    };
  return {
    label: 'On',
    detail: 'It reads mails for everyone on it.',
    tone: 'ok',
    canRetry: false,
    switchTo: 'off',
  };
}

/** "12 mails wait for the AI in 2 accounts", or that none wait. */
export function waitingSummary(accounts: readonly AdminAccount[]): string {
  const waiting = accounts.filter((account) => account.waitingMails > 0);
  const total = waiting.reduce((sum, account) => sum + account.waitingMails, 0);
  if (!total) return 'No mails wait for the AI.';
  return `${mailsWord(total)} ${total === 1 ? 'waits' : 'wait'} for the AI in ${accountsWord(waiting.length)}.`;
}

/** Accounts whose AI is the free AI, for the Turn off question. */
export const freeAIAccounts = (accounts: readonly AdminAccount[]) =>
  accounts.filter((account) => isFreeAI(account.ai.provider)).length;

/** What Try free AI now did. */
export function retryResult(accounts: number): string {
  if (!accounts) return 'Tried again. No mails were waiting.';
  return `Tried again. The waiting mails of ${accountsWord(accounts)} are being read.`;
}

/** What Read waiting mails did, in full. */
export function readWaitingResult(offered: number): string {
  if (offered > 0) return `Sent ${mailsWord(offered)} to the AI.`;
  return 'None could go now: the AI is paused or at its daily limit. They go by themselves later.';
}

/** The same in a word or two, for the button in the accounts table. */
export const readWaitingShort = (offered: number) =>
  offered > 0 ? `Sent ${count(offered)}` : 'None could go';
