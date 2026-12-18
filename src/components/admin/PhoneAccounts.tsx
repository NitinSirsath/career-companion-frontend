import { useState } from 'react';
import type { AdminAccount } from '../../contracts/admin';
import { ACCOUNTS_PER_PAGE, count } from '../../lib/admin';
import { filterAccounts, type AccountFilter } from '../../lib/adminAccounts';
import { accountName, accountNote, lastActiveLabel } from '../../lib/adminPhone';
import { cn } from '../../lib/utils';
import { PlainLinkRow, PlainRow, PlainSection } from '../phone/PlainList';
import { Pagination } from '../ui/pagination';
import { ToolbarSearch } from '../ui/toolbar';
import { AccountFilters } from './AccountFilters';

function AccountRow({ account }: { account: AdminAccount }) {
  const note = accountNote(account);
  return (
    <PlainLinkRow
      to="/admin/accounts/$accountId"
      params={{ accountId: account.id }}
      detail={<span className={cn(note.red && 'text-late')}>{note.text}</span>}
      value={lastActiveLabel(account)}
    >
      <span className="break-all">{accountName(account)}</span>
    </PlainLinkRow>
  );
}

/**
 * The Accounts tab on phones (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): search, the filters
 * in one row, then the accounts that fit, newest first, 25 at a time; each opens its own page.
 */
export function PhoneAccounts({
  accounts,
  filter,
  onFilter,
}: {
  accounts: readonly AdminAccount[];
  filter: AccountFilter;
  onFilter: (filter: AccountFilter) => void;
}) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const list = filterAccounts(accounts, filter, search);
  const page = list.slice(offset, offset + ACCOUNTS_PER_PAGE);
  const last = Math.min(offset + ACCOUNTS_PER_PAGE, list.length);
  const test = accounts.filter((account) => account.testAccount).length;
  return (
    <>
      <ToolbarSearch
        label="Search accounts"
        placeholder="Search name or email"
        value={search}
        onChange={(words) => {
          setSearch(words);
          setOffset(0);
        }}
      />
      <AccountFilters
        accounts={accounts}
        value={filter}
        onChange={(next) => {
          onFilter(next);
          setOffset(0);
        }}
        className="phone-bleed mt-2.5 mb-4 px-[18px]"
      />
      <PlainSection
        label={`Accounts · ${count(list.length)}`}
        note={test ? `${test} test ${test === 1 ? 'account' : 'accounts'} not counted` : undefined}
      >
        {page.map((account) => (
          <AccountRow key={account.id} account={account} />
        ))}
        {list.length === 0 && <PlainRow>No account fits. Clear the search or pick All.</PlainRow>}
        {list.length > ACCOUNTS_PER_PAGE && (
          <Pagination
            offset={offset}
            limit={ACCOUNTS_PER_PAGE}
            hasNext={last < list.length}
            onPrevious={() => setOffset(Math.max(0, offset - ACCOUNTS_PER_PAGE))}
            onNext={() => setOffset(offset + ACCOUNTS_PER_PAGE)}
            summary={`${offset + 1}–${last} of ${count(list.length)}`}
          />
        )}
      </PlainSection>
    </>
  );
}
