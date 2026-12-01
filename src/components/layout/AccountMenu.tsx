import { Menu } from '@base-ui/react/menu';
import { CheckIcon } from 'lucide-react';
import { onlineManager } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { logout, type User } from '../../api/auth';
import { turnOffHere } from '../../lib/alerts';
import { openInstall, useInstall } from '../../lib/install';
import { dropAllKeptReplies } from '../../lib/keptReply';
import { OFFLINE_CHANGE } from '../../lib/offline';
import { forgetOfflineCopies } from '../../lib/offlineCopy';
import { THEME_CHOICES } from '../../lib/theme';
import { cn } from '../../lib/utils';
import { useTheme } from '../ThemeProvider';
import { Avatar } from '../ui/avatar';
import { ITEM_CLASS, POPUP_CLASS } from '../ui/select';
import { showToast } from '../ui/toast';

export async function logOutAndLeave() {
  // Signing out needs the server: offline, the user stays signed in and is told so.
  if (!onlineManager.isOnline()) {
    showToast(OFFLINE_CHANGE, { offline: true });
    return;
  }
  // Alerts for this user stop on this device, while the server still knows who is signed in. The
  // browser drops its push address even when that call fails.
  await turnOffHere().catch(() => undefined);
  // Unsent replies and the copies for offline pages go too: the next person here sees none.
  dropAllKeptReplies();
  await forgetOfflineCopies();
  await logout();
  window.location.href = '/login';
}

/** The round picture at the right of the top bar; opens Account, the theme and Log out. */
export function AccountMenu({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const name = user?.name || user?.email || 'Account';
  const { kind: installKind } = useInstall();
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Account menu"
        className="flex w-12 shrink-0 md:w-14 cursor-pointer items-center justify-center border-l border-border-subtle md:border-[var(--shell-line)] transition-colors duration-70 ease-standard hover:bg-layer-hover data-popup-open:bg-layer-hover"
      >
        <Avatar name={name} me className="size-7 text-[13px]" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={0} className="z-50 outline-none">
          <Menu.Popup className={cn(POPUP_CLASS, 'w-65')}>
            {user && (
              <div className="mb-1 border-b border-border-subtle px-4 pt-2 pb-3">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className="truncate text-xs text-text-secondary">{user.email}</p>
              </div>
            )}
            <Menu.Item className={ITEM_CLASS} onClick={() => void navigate({ to: '/account' })}>
              Account
            </Menu.Item>
            <Menu.Group>
              <Menu.GroupLabel className="px-4 pt-2 pb-1 text-xs text-text-secondary">
                Theme
              </Menu.GroupLabel>
              <Menu.RadioGroup value={theme} onValueChange={(next) => setTheme(next)}>
                {THEME_CHOICES.map((choice) => (
                  <Menu.RadioItem
                    key={choice.value}
                    value={choice.value}
                    closeOnClick
                    className={ITEM_CLASS}
                  >
                    {choice.label}
                    <Menu.RadioItemIndicator className="flex text-link">
                      <CheckIcon size={16} aria-hidden="true" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Group>
            {/* Only where the app can be installed and is not yet (owner, 18 Nov 2026). */}
            {installKind && (
              <Menu.Item className={ITEM_CLASS} onClick={openInstall}>
                Install app
              </Menu.Item>
            )}
            <Menu.Separator className="my-1 h-px bg-border-subtle" />
            <Menu.Item className={ITEM_CLASS} onClick={() => void logOutAndLeave()}>
              Log out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
