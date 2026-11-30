import { RefreshCwIcon } from 'lucide-react';
import { useGmailStatus, useSyncNow } from '../../api/gmail';
import { mailDateTime } from '../../lib/mails';
import { Button } from '../ui/button';
import { EdgeLight } from '../ui/edge-light';

/**
 * "Synced Today, 10:00 PM · Sync now" beside the Mails title on laptops: when mail last came in,
 * and the way to fetch it now. Phones show the time in the status line under the title, and sync
 * from the refresh in the top bar.
 */
export function SyncLine() {
  const { data } = useGmailStatus();
  const sync = useSyncNow();
  if (!data?.connected) return null;
  const syncing = sync.isPending || data.syncStatus === 'SYNCING';
  const last = typeof data.lastSyncedAt === 'string' ? data.lastSyncedAt : null;
  const synced = last ? `Synced ${mailDateTime(last)}` : 'Not synced yet';
  const label = syncing ? 'Syncing…' : 'Sync now';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-xs text-text-tertiary">{synced}</span>
      {/* The soft white light runs round it while Gmail syncs, in place of a spinner (owner,
          30 Nov 2026). */}
      <EdgeLight tone="work" on={syncing} className="rounded-full">
        <Button
          variant="secondary"
          disabled={syncing}
          aria-busy={syncing || undefined}
          onClick={() => sync.mutate()}
        >
          <RefreshCwIcon size={16} aria-hidden="true" />
          {label}
        </Button>
      </EdgeLight>
    </div>
  );
}
