import type { ReactNode } from 'react';
import { format } from 'date-fns';
import { useAdminOverview } from '../../api/admin';
import { PageHeader } from '../layout/PageHeader';
import { usePhoneNav } from '../phone/phoneNav';
import { PhoneRefreshCapsule } from '../phone/PhoneRefresh';
import { SectionError } from '../ui/section-error';
import { SkeletonList } from '../ui/skeleton';
import { LaptopAdmin } from './LaptopAdmin';
import { PhoneAdmin } from './PhoneAdmin';

/**
 * The Admin page (owner, 18 Nov 2026; four tabs since 18 Dec 2026, mock `MOCKS/admin-1218/`): what
 * needs a look and how full the beta is, every account with Suspend and Resume, who asked for an
 * invite, and messages to users. Account facts and counts only, never anyone's mail. Only for
 * ADMIN_EMAILS.
 */
export function AdminPage() {
  const phone = !!usePhoneNav();
  const overview = useAdminOverview();
  const data = overview.data;
  let body: ReactNode;
  if (overview.isLoading) body = <SkeletonList rows={4} label="Loading the Admin page" />;
  else if (overview.error || !data)
    body = (
      <SectionError title="Could not load the Admin page" onRetry={() => void overview.refetch()} />
    );
  else body = phone ? <PhoneAdmin overview={data} /> : <LaptopAdmin overview={data} />;
  return (
    <div className="flex flex-col gap-4">
      <PhoneRefreshCapsule />
      <PageHeader
        phoneSmallTitle
        className={phone ? 'mb-2' : 'mb-0'}
        title="Admin"
        description={
          phone
            ? "Only you see this. Counts only, never anyone's mail."
            : "Only you see this page. Account facts and counts, never anyone's mail."
        }
        refresh
        actions={
          data &&
          !phone && (
            <span className="text-xs text-text-secondary">
              Updated {format(new Date(data.generatedAt), 'h:mm a')}
            </span>
          )
        }
      />
      {body}
    </div>
  );
}
