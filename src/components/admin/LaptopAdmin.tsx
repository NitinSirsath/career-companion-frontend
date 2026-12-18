import { useFreeAIMoney } from '../../api/admin';
import { useAdminCoreList } from '../../api/coreList';
import { useAdminInvites } from '../../api/invites';
import type { AdminOverview } from '../../contracts/admin';
import { needsALook } from '../../lib/admin';
import { adminTabItems } from '../../lib/adminTabs';
import { TabPanel, Tabs } from '../ui/tabs';
import { AccountPanel } from './AccountPanel';
import { AdminAccounts } from './AdminAccounts';
import { AdminCoreList } from './AdminCoreList';
import { AdminInvites } from './AdminInvites';
import { AdminMessages } from './AdminMessages';
import { AdminOverviewTab } from './AdminOverview';
import { useAdminView } from './useAdminView';

/**
 * The Admin page on laptops (owner, 18 Dec 2026, mock `MOCKS/admin-1218/`): four tabs in place of
 * one long page. Overview is what needs the owner and how the beta is doing, Accounts is every
 * account with search and filters, Lists is who joined the core list and who asked for an invite,
 * Messages writes to users. An account opens at the side over any tab.
 */
export function LaptopAdmin({ overview }: { overview: AdminOverview }) {
  const view = useAdminView();
  const money = useFreeAIMoney();
  const invites = useAdminInvites();
  const members = useAdminCoreList();
  const items = needsALook(overview, money.data);
  const tabs = adminTabItems(
    {
      look: items.length,
      accounts: overview.accounts.length,
      lists: (members.data?.length ?? 0) + (invites.data?.length ?? 0),
    },
    false,
  );
  return (
    <Tabs
      label="Admin sections"
      look="underline"
      items={tabs}
      value={view.tab}
      onValueChange={(tab) => view.go({ tab })}
      className="[&>[role=tablist]]:mb-6 [&>[role=tablist]]:border-b [&>[role=tablist]]:border-border-subtle"
    >
      <TabPanel value="overview">
        <AdminOverviewTab overview={overview} items={items} view={view} />
      </TabPanel>
      <TabPanel value="accounts">
        <AdminAccounts
          accounts={overview.accounts}
          filter={view.filter}
          onFilter={(filter) => view.go({ tab: 'accounts', filter, account: view.account })}
          openId={view.account}
          onOpen={(account) => view.go({ tab: 'accounts', filter: view.filter, account })}
        />
      </TabPanel>
      <TabPanel value="lists" className="flex max-w-[680px] flex-col gap-9">
        <AdminCoreList />
        <AdminInvites />
      </TabPanel>
      <TabPanel value="messages">
        <AdminMessages accounts={overview.accounts} to={view.to} />
      </TabPanel>
      <AccountPanel
        account={overview.accounts.find((account) => account.id === view.account)}
        onClose={() => view.go({ tab: view.tab, filter: view.filter })}
        onMessage={(to) => view.go({ tab: 'messages', to })}
      />
    </Tabs>
  );
}
