import type { ReactNode } from 'react';
import { useFreeAIMoney } from '../../api/admin';
import { moneyLow, usd } from '../../lib/admin';
import { cn } from '../../lib/utils';
import { PlainRow } from '../phone/PlainList';
import { SectionError } from '../ui/section-error';
import { SkeletonList } from '../ui/skeleton';

/** One amount under its small grey name. */
function Amount({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-text-tertiary">{name}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

/**
 * What the free AI cost on OpenRouter, in the Free AI panel on laptops: today, this month and what
 * is left of the key's limit, with a bar that turns yellow under a fifth. Asked when the page opens.
 */
export function FreeAIMoney() {
  const { data: money, isLoading } = useFreeAIMoney();
  const line = 'mt-3 border-t border-border-default pt-3 leading-5';
  if (isLoading) return <p className={cn(line, 'text-text-tertiary')}>Checking OpenRouter…</p>;
  if (!money || money.state === 'UNAVAILABLE')
    return (
      <p className={cn(line, 'text-text-secondary')}>
        Could not check OpenRouter. Refresh to try again.
      </p>
    );
  if (money.state === 'NO_KEY')
    return <p className={cn(line, 'text-text-secondary')}>The free AI key is not set.</p>;
  const low = moneyLow(money);
  const hasLimit = money.leftUsd !== null && money.limitUsd !== null;
  const share = hasLimit && money.limitUsd ? (money.leftUsd ?? 0) / money.limitUsd : 0;
  return (
    <div className={line}>
      <dl className="flex justify-between gap-3 tabular-nums">
        <Amount name="Today">{usd(money.todayUsd)}</Amount>
        <Amount name="This month">{usd(money.monthUsd)}</Amount>
        {hasLimit && (
          <Amount name={`Left of ${usd(money.limitUsd ?? 0)}`}>
            <span className={cn(low && 'text-tag-yellow')}>{usd(money.leftUsd ?? 0)}</span>
          </Amount>
        )}
      </dl>
      {hasLimit && (
        <span
          aria-hidden="true"
          className="mt-2 block h-1 overflow-hidden rounded-full bg-surface-selected"
        >
          <span
            className={cn('block h-full rounded-full', low ? 'bg-tag-yellow' : 'bg-ok')}
            style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
          />
        </span>
      )}
    </div>
  );
}

/** The same on phones: today, this month and what is left, as plain rows. */
export function PhoneMoneyRows() {
  const money = useFreeAIMoney();
  const data = money.data;
  if (money.isLoading) return <SkeletonList rows={2} label="Checking OpenRouter" />;
  if (!data || data.state === 'UNAVAILABLE')
    return <SectionError title="Could not check OpenRouter" onRetry={() => void money.refetch()} />;
  if (data.state === 'NO_KEY') return <PlainRow>The free AI key is not set.</PlainRow>;
  return (
    <>
      <PlainRow value={usd(data.todayUsd)}>Today</PlainRow>
      <PlainRow value={usd(data.monthUsd)}>This month</PlainRow>
      {data.leftUsd !== null && data.limitUsd !== null && (
        <PlainRow value={`${usd(data.leftUsd)} of ${usd(data.limitUsd)}`}>Left</PlainRow>
      )}
    </>
  );
}
