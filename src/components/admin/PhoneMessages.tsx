import { useState } from 'react';
import { SendIcon } from 'lucide-react';
import { useSentMessages } from '../../api/messages';
import type { AdminAccount } from '../../contracts/admin';
import { BarField, PhoneBottomBar } from '../phone/BottomBar';
import { PlainRow, PlainSection } from '../phone/PlainList';
import { SectionError } from '../ui/section-error';
import { SkeletonList } from '../ui/skeleton';
import { MessageSheet, SentRow } from './MessageSheet';

/** The last 10 sent, newest first, each with Remove; or that none went out yet. */
function SentRows() {
  const sent = useSentMessages();
  if (sent.isLoading) return <SkeletonList rows={2} label="Loading sent messages" />;
  if (sent.error) return <SectionError title="Could not load sent messages" />;
  if (!sent.data?.messages.length) return <PlainRow>None yet.</PlainRow>;
  return sent.data.messages.map((message) => <SentRow key={message.id} message={message} />);
}

/**
 * The Messages tab on phones (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): what was sent, and
 * "Message to everyone" in the bottom glass bar, which shows on this tab only and opens the
 * message sheet.
 */
export function PhoneMessages({ accounts }: { accounts: readonly AdminAccount[] }) {
  const [writing, setWriting] = useState(false);
  return (
    <>
      <PlainSection
        label="Sent"
        note="The last 10. A message shows at the top of the app until closed."
      >
        <SentRows />
      </PlainSection>
      <PhoneBottomBar label="Admin actions">
        <BarField icon={<SendIcon aria-hidden="true" />} onClick={() => setWriting(true)}>
          Message to everyone
        </BarField>
      </PhoneBottomBar>
      <MessageSheet open={writing} onOpenChange={setWriting} accounts={accounts} />
    </>
  );
}
