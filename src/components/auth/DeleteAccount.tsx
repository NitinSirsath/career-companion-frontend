import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { deleteAccount } from '../../api/auth';
import type { DeleteAccountRequest, UserProfile } from '../../contracts/auth';
import { dropThisDevice } from '../../lib/alerts';
import { dropAllKeptReplies } from '../../lib/keptReply';
import { forgetOfflineCopies } from '../../lib/offlineCopy';
import { AFTER_DELETE_PATH, deleteAccountFormSchema, NOT_THIS_ACCOUNT } from '../../lib/signIn';
import { SettingsSection } from '../layout/SettingsSection';
import { usePhoneNav } from '../phone/phoneNav';
import { PlainRow, PlainSection } from '../phone/PlainList';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { InlineNotification } from '../ui/notification';

const WHAT_IT_DOES = 'Deletes your account and everything NorthList keeps for you, for good.';

/**
 * The account is gone on the server. This device forgets it too (alerts, unsent replies, the
 * copies for offline pages), then the sign-in page says the account is deleted.
 */
async function leaveAfterDelete() {
  await dropThisDevice().catch(() => undefined);
  dropAllKeptReplies();
  await forgetOfflineCopies().catch(() => undefined);
  window.location.href = AFTER_DELETE_PATH;
}

/** "Delete your account?": it says what goes and asks for the account's email before it deletes. */
function DeleteAccountDialog({
  profile,
  open,
  onOpenChange,
}: {
  profile: UserProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useMutation({ mutationFn: deleteAccount, onSuccess: leaveAfterDelete });
  const form = useForm<DeleteAccountRequest>({
    resolver: zodResolver(deleteAccountFormSchema(profile.email)),
    defaultValues: { email: '' },
  });
  // Once deleted, the dialog stays as it is until the sign-in page opens.
  const busy = remove.isPending || remove.isSuccess;
  const problem = form.formState.errors.email;
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && onOpenChange(value)}>
      <DialogContent>
        <form
          noValidate
          aria-label="Delete account"
          className="contents"
          onSubmit={form.handleSubmit((input) => remove.mutate(input))}
        >
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              NorthList deletes your account and everything it keeps for you: the mails it read,
              your applications with their steps and dates, AI results and keys, and what NorthList
              Apply sent. It also gives up its access to your Gmail. Your mails in Gmail stay as
              they are. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {profile.testAccount && (
            <p className="text-sm text-text-secondary">
              This is a test account: it comes back empty, with the same password.
            </p>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-account-email" className="text-xs text-text-secondary">
              Type{' '}
              <span className="font-semibold break-all text-text-primary">{profile.email}</span> to
              confirm
            </Label>
            <Input
              id="delete-account-email"
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!problem}
              {...form.register('email')}
            />
            {problem && <p className="text-sm text-status-error">{NOT_THIS_ACCOUNT}</p>}
          </div>
          {remove.isError && (
            <InlineNotification kind="error">
              Your account was not deleted. Try again.
            </InlineNotification>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              {busy ? 'Deleting…' : 'Delete account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The risky action, red and last on the Account page: it asks first. */
export function DeleteAccount({ profile }: { profile: UserProfile }) {
  const [open, setOpen] = useState(false);
  const phone = !!usePhoneNav();
  // A new dialog each time it opens: an email typed before is not kept.
  const dialog = open && <DeleteAccountDialog profile={profile} open onOpenChange={setOpen} />;
  if (phone)
    return (
      <PlainSection note={WHAT_IT_DOES}>
        <PlainRow onClick={() => setOpen(true)} tone="red" center>
          Delete account
        </PlainRow>
        {dialog}
      </PlainSection>
    );
  return (
    <SettingsSection title="Delete account" help={WHAT_IT_DOES}>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete account
        </Button>
      </div>
      {dialog}
    </SettingsSection>
  );
}
