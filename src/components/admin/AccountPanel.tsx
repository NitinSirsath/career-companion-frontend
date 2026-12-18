import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { XIcon } from 'lucide-react';
import { problem, useReadWaiting } from '../../api/admin';
import type { AdminAccount } from '../../contracts/admin';
import { whenLabel } from '../../lib/admin';
import { accountFactRows, STATE_TONE_CLASS } from '../../lib/adminAccounts';
import { readWaitingResult } from '../../lib/adminAI';
import { accountName } from '../../lib/adminPhone';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { ResumeButton, SuspendDialog } from './AdminAccounts';

/** The small grey line over the name: whose account this is. */
function kindOf(account: AdminAccount) {
  if (account.self) return 'Your own account';
  return account.testAccount ? 'Test account, not counted' : 'Account';
}

/** Why the account is suspended, and what the user wrote when asking to resume. */
function SuspensionNote({ account }: { account: AdminAccount }) {
  const suspension = account.suspension;
  if (!suspension) return null;
  return (
    <div className="mt-4 rounded-xl bg-surface-subtle px-3.5 py-3 text-sm leading-5">
      <h3 className="text-xs font-semibold">Why it is suspended</h3>
      <p className="break-words text-text-secondary">{suspension.reason}</p>
      {suspension.request && (
        <p className="mt-1.5 break-words">
          Asked to resume, {whenLabel(suspension.request.sentAt)}: &ldquo;
          {suspension.request.text}&rdquo;
        </p>
      )}
    </div>
  );
}

/** One account's facts and buttons. Keyed by the account, so another account starts clean. */
function PanelBody({
  account,
  onMessage,
  onSuspend,
}: {
  account: AdminAccount;
  onMessage: (id: string) => void;
  onSuspend: () => void;
}) {
  const read = useReadWaiting();
  const name = accountName(account);
  let readNote: string | undefined;
  if (read.error) readNote = problem(read.error);
  else if (read.data) readNote = readWaitingResult(read.data.offered);
  return (
    <>
      <p className="pr-10 text-xs text-text-secondary">{kindOf(account)}</p>
      <Dialog.Title className="mt-3 text-[20px] leading-[26px] font-semibold tracking-[-0.012em] break-words">
        {name}
      </Dialog.Title>
      {name !== account.email && (
        <p className="mt-0.5 text-sm break-all text-text-secondary">{account.email}</p>
      )}
      <SuspensionNote account={account} />
      <dl className="mt-4 border-t border-border-subtle text-sm">
        {accountFactRows(account).map((fact) => (
          <div
            key={fact.label}
            className="flex justify-between gap-4 border-b border-border-subtle py-2"
          >
            <dt className="text-text-secondary">{fact.label}</dt>
            <dd
              className={cn(
                'text-right',
                fact.tone === 'plain' ? 'text-text-primary' : STATE_TONE_CLASS[fact.tone],
              )}
            >
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {account.suspension && <ResumeButton account={account} />}
        {account.waitingMails > 0 && !account.suspension && (
          <Button size="sm" loading={read.isPending} onClick={() => read.mutate(account.id)}>
            {read.isPending ? 'Sending…' : 'Read waiting mails now'}
          </Button>
        )}
        {!account.self && (
          <Button size="sm" variant="secondary" onClick={() => onMessage(account.id)}>
            Message
          </Button>
        )}
      </div>
      {readNote && (
        <p role="status" className="mt-2 text-xs leading-[18px] text-text-secondary">
          {readNote}
        </p>
      )}
      {!account.self && !account.suspension && (
        <Button size="sm" variant="danger-ghost" className="mt-2 -ml-3" onClick={onSuspend}>
          Suspend…
        </Button>
      )}
      <p className="mt-4 text-xs leading-[18px] text-text-tertiary">
        Account facts and counts only. You never see their mail.
      </p>
    </>
  );
}

/**
 * One account at the side of the Admin page, on laptops (owner, 18 Dec 2026, mock
 * `MOCKS/admin-1218/`): every fact about it and what the owner can do: read its waiting mails,
 * write to it, suspend or resume it. The page behind stays in use, so another row opens another
 * account; × and Escape close it.
 */
export function AccountPanel({
  account,
  onClose,
  onMessage,
}: {
  account: AdminAccount | undefined;
  onClose: () => void;
  onMessage: (id: string) => void;
}) {
  // The id, so the question goes away when another account opens.
  const [suspendingId, setSuspendingId] = useState<string>();
  const suspending = !!account && suspendingId === account.id;
  return (
    <>
      <Dialog.Root
        open={!!account}
        // Escape answers the Suspend question first; the panel stays.
        onOpenChange={(open) => !open && !suspending && onClose()}
        modal={false}
        disablePointerDismissal
      >
        <Dialog.Portal>
          <Dialog.Popup className="fixed top-0 right-0 bottom-0 z-40 w-[400px] max-w-full animate-fade-in overflow-y-auto border-l border-border-default bg-surface px-6 pt-5 pb-7 text-text-primary shadow-popup outline-none">
            {account && (
              <PanelBody
                key={account.id}
                account={account}
                onMessage={onMessage}
                onSuspend={() => setSuspendingId(account.id)}
              />
            )}
            <Dialog.Close
              aria-label="Close account"
              className="absolute top-4 right-4 flex size-8 cursor-pointer items-center justify-center rounded-full text-text-secondary transition-colors duration-70 ease-standard hover:bg-layer-hover hover:text-text-primary"
            >
              <XIcon size={16} aria-hidden="true" />
            </Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      {/* Beside the panel, not inside it: a dialog inside another one gets no dimmed page. */}
      {suspending && <SuspendDialog account={account} onClose={() => setSuspendingId(undefined)} />}
    </>
  );
}
