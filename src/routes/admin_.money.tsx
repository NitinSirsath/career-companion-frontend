import { createFileRoute, notFound } from '@tanstack/react-router';
import { AdminMoneyRoute } from '../components/admin/AdminMoneyPage';
import { RouteErrorPage } from '../components/errors/RouteErrorPage';

/** The old Admin › Free AI address: the free AI is on the Admin page's Overview tab now. */
export const Route = createFileRoute('/admin_/money')({
  beforeLoad: ({ context }) => {
    if (!context.user?.admin) throw notFound();
  },
  errorComponent: RouteErrorPage,
  component: AdminMoneyRoute,
});
