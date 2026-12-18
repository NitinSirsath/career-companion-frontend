import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { LoginPage } from '../components/auth/LoginPage';
import { safeNextPath } from '../lib/signIn';

const loginSearchSchema = z.object({
  error: z.string().optional(),
  /** The page to open after sign-in. */
  next: z.string().optional(),
  /** Set when the user just deleted their account: the page says so. */
  deleted: z.boolean().optional().catch(undefined),
});

export const Route = createFileRoute('/login')({
  component: Login,
  validateSearch: (search) => loginSearchSchema.parse(search),
});

function Login() {
  const { error, next, deleted } = Route.useSearch();
  return <LoginPage error={error} next={safeNextPath(next)} deleted={deleted} />;
}
