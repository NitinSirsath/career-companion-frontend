import { useState } from 'react';
import { format } from 'date-fns';
import { useAdminCoreList } from '../../api/coreList';
import type { AdminCoreMember } from '../../contracts/coreList';
import { PlainRow, PlainSection } from '../phone/PlainList';
import { showToast } from '../ui/toast';

/** Rows shown before "Show all". */
export const CORE_MEMBERS_SHOWN = 10;

const day = (member: AdminCoreMember) => format(new Date(member.joinedAt), 'MMM d');

/** Every address, one per line, to write to the members. */
async function copyEmails(members: readonly AdminCoreMember[]) {
  try {
    await navigator.clipboard.writeText(members.map((member) => member.email).join('\n'));
    showToast(members.length === 1 ? 'Copied 1 email' : `Copied ${members.length} emails`);
  } catch {
    showToast('Could not copy. Try again.');
  }
}

function useShown() {
  const members = useAdminCoreList();
  const [all, setAll] = useState(false);
  const list = members.data ?? [];
  return {
    members,
    list,
    shown: all ? list : list.slice(0, CORE_MEMBERS_SHOWN),
    more: !all && list.length > CORE_MEMBERS_SHOWN,
    showAll: () => setAll(true),
  };
}

/** The list under the title: loading, a problem, nobody yet, or the rows. */
function LaptopRows({ state }: { state: ReturnType<typeof useShown> }) {
  const { members, list, shown, more, showAll } = state;
  const line = 'border-b border-border-subtle px-2.5 py-2.5 text-sm text-text-secondary';
  if (members.isLoading) return <p className={line}>Loading…</p>;
  if (members.isError)
    return (
      <p className={line}>
        Could not load the core list.{' '}
        <button
          type="button"
          onClick={() => void members.refetch()}
          className="cursor-pointer text-link underline"
        >
          Try again
        </button>
      </p>
    );
  if (!list.length)
    return (
      <p className={line}>
        Nobody yet. Users join in the steps before Google’s screen, with “Join the core list”.
      </p>
    );
  return (
    <ul>
      {shown.map((member) => (
        <li
          key={member.email}
          className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_3.5rem] items-baseline gap-4 border-b border-border-subtle px-2.5 py-2.5 text-sm"
        >
          <span className="truncate">{member.email}</span>
          <span className="truncate text-text-secondary">{member.name ?? ''}</span>
          <span className="text-right text-text-tertiary tabular-nums">{day(member)}</span>
        </li>
      ))}
      {more && (
        <li className="px-2.5 py-2.5 text-sm">
          <button
            type="button"
            onClick={showAll}
            className="cursor-pointer text-link hover:underline"
          >
            Show all {list.length}
          </button>
        </li>
      )}
    </ul>
  );
}

/**
 * The core list on the laptop Admin page's Lists tab (owner, 18 Dec 2026): who joined, newest
 * first, with Copy emails. The owner writes to them himself; the app sends them nothing.
 */
export function AdminCoreList() {
  const state = useShown();
  const { list } = state;
  return (
    <section aria-labelledby="admin-core-list-title">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <h2
          id="admin-core-list-title"
          className="flex items-baseline gap-2 text-xs font-semibold text-text-secondary"
        >
          Core list
          {list.length > 0 && <span className="font-medium">· {list.length}</span>}
        </h2>
        {list.length > 0 && (
          <button
            type="button"
            onClick={() => void copyEmails(list)}
            className="cursor-pointer text-xs text-link hover:underline"
          >
            Copy emails
          </button>
        )}
      </div>
      <LaptopRows state={state} />
    </section>
  );
}

/** The core list on the phone Lists tab: the same list as plain rows, Copy emails on top. */
export function PhoneCoreList() {
  const { members, list, shown, more, showAll } = useShown();
  if (members.isLoading) return null;
  // A problem must not look like an empty list.
  if (members.isError)
    return (
      <PlainSection label="Core list">
        <PlainRow onClick={() => void members.refetch()}>
          Could not load the core list. Tap to try again.
        </PlainRow>
      </PlainSection>
    );
  return (
    <PlainSection
      label={list.length ? `Core list · ${list.length}` : 'Core list'}
      note={list.length ? undefined : 'Nobody yet.'}
      action={
        list.length ? { label: 'Copy emails', onClick: () => void copyEmails(list) } : undefined
      }
    >
      {shown.map((member) => (
        <PlainRow key={member.email} detail={member.name ?? undefined} value={day(member)}>
          <span className="break-all">{member.email}</span>
        </PlainRow>
      ))}
      {more && (
        <PlainRow onClick={showAll} center>
          Show all {list.length}
        </PlainRow>
      )}
    </PlainSection>
  );
}
