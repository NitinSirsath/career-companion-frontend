import { useState } from 'react';
import { useRemoveMessage, useSendMessage, useSentMessages } from '../../api/messages';
import type { AdminAccount } from '../../contracts/admin';
import { OWNER_MESSAGE_MAX_LENGTH, type AdminSentMessage } from '../../contracts/messages';
import { count } from '../../lib/admin';
import { devicesWord, EVERYONE, sentLine } from '../../lib/adminMessages';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { InlineNotification } from '../ui/notification';
import { Select } from '../ui/select';
import { SectionError } from '../ui/section-error';
import { SkeletonList } from '../ui/skeleton';
import { Switch } from '../ui/switch';
import { Tag } from '../ui/tag';
import { Textarea } from '../ui/textarea';

function SentRow({ message }: { message: AdminSentMessage }) {
  const remove = useRemoveMessage();
  const removed = message.removedAt !== null;
  return (
    <li className="flex items-start gap-3 border-b border-border-subtle py-3 pr-1 pl-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          {sentLine(message)}
          {removed && <Tag>Removed</Tag>}
        </p>
        <p className={removed ? 'break-words text-text-tertiary' : 'break-words'}>{message.text}</p>
      </div>
      {!removed && (
        <Button
          size="sm"
          variant="secondary"
          loading={remove.isPending}
          onClick={() => remove.mutate(message.id)}
        >
          {remove.isPending ? 'Removing…' : 'Remove'}
        </Button>
      )}
    </li>
  );
}

/** The alert switch, with how many devices would get it. */
function AlertLine({
  checked,
  onChange,
  devices,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  devices: number;
}) {
  return (
    <span className="flex items-center gap-2.5 text-sm">
      <Switch
        label="Also send as an alert"
        checked={checked}
        onCheckedChange={onChange}
        disabled={devices === 0}
      />
      Also send as an alert
      <span className="text-text-tertiary">
        · {devices ? `${devicesWord(devices)} with alerts on` : 'no devices with alerts on'}
      </span>
    </span>
  );
}

/** The last 10 sent, newest first. */
function SentList({ sent }: { sent: ReturnType<typeof useSentMessages> }) {
  if (sent.isLoading) return <SkeletonList rows={2} label="Loading sent messages" />;
  if (sent.error) return <SectionError title="Could not load sent messages" />;
  if (!sent.data?.messages.length)
    return <p className="border-y border-border-subtle py-3 pl-2.5 text-sm">None yet.</p>;
  return (
    <ul aria-label="Sent messages" className="border-t border-border-subtle">
      {sent.data.messages.map((message) => (
        <SentRow key={message.id} message={message} />
      ))}
    </ul>
  );
}

/** The right half of the tab: what was sent. */
function SentColumn({ sent }: { sent: ReturnType<typeof useSentMessages> }) {
  return (
    <div className="min-w-0">
      <h2 className="mb-1.5 text-xs font-semibold text-text-secondary">
        Sent <span className="font-medium">· last 10</span>
      </h2>
      <SentList sent={sent} />
    </div>
  );
}

/** How the message will look at the top of a user's app, as the laptop notice draws it. */
function Preview({ text }: { text: string }) {
  return (
    <div className="mt-6">
      <h2 className="mb-1.5 text-xs font-semibold text-text-secondary">How they will see it</h2>
      <div className="flex items-start gap-2.5 rounded-xl bg-surface-subtle py-2.5 pr-3.5 pl-3.5 text-sm leading-5">
        <span aria-hidden="true" className="mt-1.5 size-[7px] shrink-0 rounded-full bg-link" />
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-[18px] text-text-secondary">Message from NorthList</p>
          <p className={cn('break-words whitespace-pre-line', !text && 'text-text-tertiary')}>
            {text || 'Your message shows here.'}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * The Messages tab on laptops (owner, 18 Nov 2026, approved mock `OWNER-MESSAGES-mock/`; its own
 * tab since 18 Dec 2026): write to everyone or one account; it shows at the top of their app until
 * they close it, and can also go out as an alert. Beside it, the last 10 sent, each with Remove.
 * `to` is the account picked with Message on an account.
 */
export function AdminMessages({
  accounts,
  to: givenTo,
}: {
  accounts: readonly AdminAccount[];
  to?: string;
}) {
  const sent = useSentMessages();
  const send = useSendMessage();
  const [to, setTo] = useState<string>(
    accounts.some((account) => account.id === givenTo) && givenTo ? givenTo : EVERYONE,
  );
  const [text, setText] = useState('');
  const [alsoAlert, setAlsoAlert] = useState(false);
  const devices = sent.data?.alertDevices ?? {};
  const alertCount =
    to === EVERYONE ? Object.values(devices).reduce((sum, n) => sum + n, 0) : (devices[to] ?? 0);
  const options = [
    { value: EVERYONE, label: `Everyone · ${count(accounts.length)} accounts` },
    ...accounts.map((account) => ({ value: account.id, label: account.email })),
  ];
  const ready = text.trim().length > 0;
  return (
    <section
      aria-label="Messages"
      className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-start gap-12"
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          send.mutate(
            { text: text.trim(), to, alsoAlert },
            {
              onSuccess: () => {
                setText('');
                setAlsoAlert(false);
              },
            },
          );
        }}
      >
        <h2 className="text-xs font-semibold text-text-secondary">
          Message to users{' '}
          <span className="font-medium">· shown at the top of the app until closed</span>
        </h2>
        <Select label="To" options={options} value={to} onValueChange={setTo} />
        <label htmlFor="owner-message" className="text-[13px] font-medium">
          Message
        </label>
        <Textarea
          id="owner-message"
          rows={4}
          maxLength={OWNER_MESSAGE_MAX_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="-mt-2 rounded-xl"
        />
        <AlertLine checked={alsoAlert} onChange={setAlsoAlert} devices={alertCount} />
        <span className="flex items-center justify-end gap-3">
          <span className="text-xs text-text-secondary tabular-nums">
            {text.length} / {OWNER_MESSAGE_MAX_LENGTH}
          </span>
          <Button type="submit" disabled={!ready} loading={send.isPending}>
            {send.isPending ? 'Sending…' : 'Send'}
          </Button>
        </span>
        {send.error && (
          <InlineNotification kind="error">The message was not sent. Try again.</InlineNotification>
        )}
        <Preview text={text.trim()} />
      </form>
      <SentColumn sent={sent} />
    </section>
  );
}
