import type { AdminAccount } from '../../contracts/admin';
import { count } from '../../lib/admin';
import {
  ACCOUNT_FILTER_LABEL,
  ACCOUNT_FILTERS,
  filterCounts,
  type AccountFilter,
} from '../../lib/adminAccounts';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

/**
 * The accounts list's filters as a row of buttons, each with how many accounts it holds: All,
 * Needs a look, Suspended, Test. The chosen one is dark. On phones the row scrolls sideways.
 */
export function AccountFilters({
  accounts,
  value,
  onChange,
  className,
}: {
  accounts: readonly AdminAccount[];
  value: AccountFilter;
  onChange: (filter: AccountFilter) => void;
  className?: string;
}) {
  const counts = filterCounts(accounts);
  return (
    <div
      role="group"
      aria-label="Show accounts"
      className={cn('flex gap-1.5 overflow-x-auto [scrollbar-width:none]', className)}
    >
      {ACCOUNT_FILTERS.map((filter) => (
        <Button
          key={filter}
          size="sm"
          variant={value === filter ? 'primary' : 'secondary'}
          aria-pressed={value === filter}
          onClick={() => onChange(filter)}
        >
          {ACCOUNT_FILTER_LABEL[filter]}
          <span className="tabular-nums opacity-70">{count(counts[filter])}</span>
        </Button>
      ))}
    </div>
  );
}
