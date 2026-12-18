import { CheckIcon } from 'lucide-react';
import { useSignedInEmail } from '../../api/appMode';
import { useCoreMembership, useSetCoreMembership } from '../../api/coreList';
import { CORE_LIST, coreListReach } from '../../lib/googleWarning';
import { Button } from '../ui/button';

/**
 * "Join the core list" (owner, 18 Dec 2026): one button instead of asking users to write a mail.
 * The owner then has their address and writes to them himself. Joining can be undone here.
 */
export function CoreListJoin() {
  const email = useSignedInEmail();
  const membership = useCoreMembership(true);
  const set = useSetCoreMembership();
  const member = membership.data?.member === true;
  return (
    <section
      aria-label={CORE_LIST.title}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl p-4 shadow-[inset_0_0_0_1px_var(--border-subtle)]"
    >
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold">{CORE_LIST.title}</p>
        <p className="mt-0.5 text-xs leading-[18px] text-text-secondary">
          {CORE_LIST.text} {coreListReach(email, member)}
        </p>
        {set.isError && (
          <p role="alert" className="mt-1 text-xs text-danger-text">
            {CORE_LIST.problem}
          </p>
        )}
      </div>
      {member ? (
        <p role="status" className="flex items-center gap-1.5 text-[13px] font-medium">
          <CheckIcon size={15} aria-hidden="true" className="text-ok" />
          {CORE_LIST.joined}
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 text-text-secondary"
            loading={set.isPending}
            onClick={() => set.mutate(false)}
          >
            {CORE_LIST.leave}
          </Button>
        </p>
      ) : (
        <Button
          variant="secondary"
          disabled={!membership.data}
          loading={set.isPending}
          onClick={() => set.mutate(true)}
        >
          {CORE_LIST.join}
        </Button>
      )}
    </section>
  );
}
