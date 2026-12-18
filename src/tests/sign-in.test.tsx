// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: { get: vi.fn(), post: vi.fn() },
}));

import { ApiError, api } from '../api/client';
import { AccountPage } from '../components/auth/AccountPage';
import { CreateTestUserForm } from '../components/auth/CreateTestUserForm';
import { ThemeProvider } from '../components/ThemeProvider';
import { LoginPage } from '../components/auth/LoginPage';
import { PasswordSignInForm } from '../components/auth/PasswordSignInForm';
import type { UserProfile } from '../contracts/auth';
import {
  deleteAccountFormSchema,
  googleSignInProblem,
  setPasswordFormSchema,
  signInProblem,
} from '../lib/signIn';

const post = vi.mocked(api.post);
const get = vi.mocked(api.get);
const modeFetch = vi.fn<typeof fetch>();
const profile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  id: '11111111-1111-4111-8111-111111111111',
  email: 'alex@example.com',
  name: 'Alex',
  hasPassword: false,
  hasGoogle: true,
  testAccount: false,
  admin: false,
  suspension: null,
  onboarding: null,
  ...overrides,
});

function renderWithQuery(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
const mode = (value: 'dev' | 'prod') =>
  modeFetch.mockImplementation(async () => new Response(JSON.stringify({ mode: value })));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.stubGlobal('fetch', modeFetch);
  mode('prod');
  post.mockReset();
  get.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('sign-in wording', () => {
  it("says the server's own words for the cases written for the user", () => {
    const wrong = new ApiError('Email or password is wrong.', 'http', 401, 'INVALID_CREDENTIALS');
    expect(signInProblem(wrong)).toBe('Email or password is wrong.');
    const blocked = new ApiError(
      'Too many tries. Try again in 15 minutes.',
      'http',
      429,
      'TOO_MANY_ATTEMPTS',
      { retryAfterSeconds: 900 },
    );
    expect(signInProblem(blocked)).toBe('Too many tries. Try again in 15 minutes.');
    expect(signInProblem(new ApiError('x', 'http', 400, 'VALIDATION_ERROR'))).toBe(
      'Check what you entered and try again.',
    );
    expect(signInProblem(new ApiError('Network error.', 'network'))).toBe('Network error.');
    expect(signInProblem(new ApiError('boom', 'http', 500))).toBe(
      'Something went wrong. Try again.',
    );
    expect(signInProblem(new Error('boom'))).toBe('Something went wrong. Try again.');
  });

  it('explains a failed Google sign-in', () => {
    expect(googleSignInProblem('denied')).toMatch(/denied/);
    expect(googleSignInProblem('expired')).toMatch(/expired/);
    expect(googleSignInProblem('anything')).toMatch(/unexpected/);
  });

  it('checks the set-password form', () => {
    const first = setPasswordFormSchema(false);
    expect(
      first.safeParse({ newPassword: 'long enough 1', repeatPassword: 'long enough 1' }).success,
    ).toBe(true);
    expect(first.safeParse({ newPassword: 'short', repeatPassword: 'short' }).success).toBe(false);
    const mismatch = first.safeParse({ newPassword: 'long enough 1', repeatPassword: 'different' });
    expect(mismatch.error?.issues[0]).toMatchObject({
      path: ['repeatPassword'],
      message: 'The two passwords are not the same.',
    });
    const change = setPasswordFormSchema(true).safeParse({
      newPassword: 'long enough 1',
      repeatPassword: 'long enough 1',
    });
    expect(change.error?.issues[0]).toMatchObject({ path: ['currentPassword'] });
  });
});

describe('login page', () => {
  it('offers Google first, then email and password, in prod mode, and no test user', async () => {
    renderWithQuery(<LoginPage error="denied" />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const email = screen.getByLabelText('Email');
    expect(google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByText('New here? Continuing with Google creates your account.'),
    ).toBeVisible();
    expect(screen.getByText('Google will show a warning.')).toBeVisible();
    expect(
      screen.getByText(
        /still in Google's security review for Gmail apps, so places are limited to 40 for now\. On Google's screen, choose Advanced/,
      ),
    ).toBeVisible();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Create test user' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/denied the sign-in request/);
  });

  it('opens and closes the forgot-password advice by the Password label', async () => {
    renderWithQuery(<LoginPage />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    const forgot = screen.getByRole('button', { name: 'Forgot password?' });
    expect(screen.queryByText(/set a new password on the Account page/)).not.toBeInTheDocument();
    fireEvent.click(forgot);
    expect(forgot).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Continue with Google, then set a new password/)).toBeVisible();
    fireEvent.click(forgot);
    expect(screen.queryByText(/set a new password on the Account page/)).not.toBeInTheDocument();
  });

  it('shows the light theme while open, and keeps the saved theme', async () => {
    localStorage.setItem('vite-ui-theme', 'dark');
    const view = renderWithQuery(
      <ThemeProvider>
        <LoginPage />
      </ThemeProvider>,
    );
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    expect(document.documentElement).toHaveClass('theme-light');
    expect(document.documentElement).not.toHaveClass('theme-dark');
    view.unmount();
    expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
    localStorage.removeItem('vite-ui-theme');
  });

  it('says the beta is full as a warning, with the invite form under it', async () => {
    renderWithQuery(<LoginPage error="beta_full" />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // The first notice; the Google warning is the second.
    const notice = screen.getAllByRole('status')[0];
    expect(notice).toHaveTextContent(
      "The NorthList beta is full. Places are limited to 40 until Google's security review is done. Leave your email and we'll send you an invite when more places open.",
    );
    expect(googleSignInProblem('beta_full')).toBe(notice.textContent);
    expect(screen.getByRole('form', { name: 'Get an invite' })).toBeInTheDocument();
    // Members still sign in under the form.
    const divider = screen.getByText('Already have an account? Sign in');
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    expect(divider.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers a test user and no Google sign-in in dev mode', async () => {
    mode('dev');
    renderWithQuery(<LoginPage />);
    expect(await screen.findByRole('form', { name: 'Create test user' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/^Dev mode/);
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Forgot password?' })).not.toBeInTheDocument();
  });
});

describe('login page on phones', () => {
  let wideWidth: number;
  const setWidth = (width: number) =>
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
  beforeEach(() => {
    wideWidth = window.innerWidth;
    setWidth(375);
  });
  afterEach(() => setWidth(wideWidth));

  it('shows Google as the one main button and keeps email sign-in in a sheet', async () => {
    renderWithQuery(<LoginPage />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in to NorthList' })).toBeVisible();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const email = screen.getByRole('button', { name: 'Sign in with email' });
    expect(google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('New here? This creates your account.')).toBeVisible();
    expect(screen.getByText('Google will show a warning.')).toBeVisible();
    expect(
      screen.getByText(
        "In beta and still in Google's security review, so places are limited to 40. Tap Advanced, then continue.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Every job mail, what it needs/)).not.toBeInTheDocument();
    expect(screen.queryByText('or sign in with email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();

    fireEvent.click(email);
    const sheet = await screen.findByRole('dialog', { name: 'Sign in with email' });
    expect(within(sheet).getByLabelText('Email')).toBeInTheDocument();
    expect(within(sheet).getByLabelText('Password')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Forgot password?' }));
    expect(within(sheet).getByText(/Continue with Google, then set a new password/)).toBeVisible();
  });

  it('signs in with email and password from the sheet', async () => {
    post.mockResolvedValue(profile({ hasPassword: true }));
    renderWithQuery(<LoginPage />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    press('Sign in with email');
    const sheet = await screen.findByRole('dialog', { name: 'Sign in with email' });
    fireEvent.change(within(sheet).getByLabelText('Email'), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.change(within(sheet).getByLabelText('Password'), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/auth/login', {
        email: 'alex@example.com',
        password: 'correct horse battery',
      }),
    );
  });

  it('shows a failed Google sign-in right above the Google button', async () => {
    renderWithQuery(<LoginPage error="beta_full" />);
    await waitFor(() => expect(modeFetch).toHaveBeenCalled());
    const notice = screen.getAllByRole('status')[0];
    expect(notice).toHaveTextContent(/The NorthList beta is full/);
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    expect(notice.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers email sign-in and a new test user, each in a sheet, in dev mode', async () => {
    mode('dev');
    renderWithQuery(<LoginPage />);
    const create = await screen.findByRole('button', { name: 'Create test user' });
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Create test user' })).not.toBeInTheDocument();
    fireEvent.click(create);
    const sheet = await screen.findByRole('dialog', { name: 'Create test user' });
    expect(within(sheet).getByRole('form', { name: 'Create test user' })).toBeInTheDocument();
  });
});

describe('sign in with email and password', () => {
  it('signs in and then opens the app', async () => {
    post.mockResolvedValue(profile({ hasPassword: true }));
    const onSignedIn = vi.fn();
    renderWithQuery(<PasswordSignInForm onSignedIn={onSignedIn} />);
    type('Email', '  Alex@Example.com ');
    type('Password', 'correct horse battery');
    press('Sign in');
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith('/api/auth/login', {
      email: 'alex@example.com',
      password: 'correct horse battery',
    });
  });

  it('asks for a valid email and a password before it sends anything', async () => {
    renderWithQuery(<PasswordSignInForm onSignedIn={vi.fn()} />);
    type('Email', 'not-an-email');
    press('Sign in');
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('shows why sign-in was refused, and does not open the app', async () => {
    post.mockRejectedValue(
      new ApiError('Email or password is wrong.', 'http', 401, 'INVALID_CREDENTIALS'),
    );
    const onSignedIn = vi.fn();
    renderWithQuery(<PasswordSignInForm onSignedIn={onSignedIn} />);
    type('Email', 'alex@example.com');
    type('Password', 'not the password');
    press('Sign in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.');
    expect(onSignedIn).not.toHaveBeenCalled();

    post.mockRejectedValue(
      new ApiError('Too many tries. Try again in 15 minutes.', 'http', 429, 'TOO_MANY_ATTEMPTS'),
    );
    press('Sign in');
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Too many tries. Try again in 15 minutes.',
      ),
    );
  });
});

describe('create test user', () => {
  it('creates the user with no name when the name is left empty', async () => {
    post.mockResolvedValue(profile({ hasPassword: true, hasGoogle: false, name: null }));
    const onSignedIn = vi.fn();
    renderWithQuery(<CreateTestUserForm onSignedIn={onSignedIn} />);
    type('Email', 'alex@test.local');
    type('Password', 'a good long password');
    press('Create test user');
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith('/api/auth/register', {
      email: 'alex@test.local',
      password: 'a good long password',
    });
  });

  it('sends the name when one is given, and refuses a short password', async () => {
    post.mockResolvedValue(profile({ hasPassword: true, hasGoogle: false }));
    renderWithQuery(<CreateTestUserForm onSignedIn={vi.fn()} />);
    type(/^Name/, ' Alex Tester ');
    type('Email', 'alex@test.local');
    type('Password', 'short');
    press('Create test user');
    await waitFor(() =>
      expect(screen.getByText('Use at least 10 characters.')).toHaveClass('text-status-error'),
    );
    expect(post).not.toHaveBeenCalled();

    type('Password', 'a good long password');
    press('Create test user');
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/auth/register', {
        email: 'alex@test.local',
        password: 'a good long password',
        name: 'Alex Tester',
      }),
    );
  });
});

describe('account page', () => {
  it('lets a Google user set a first password, then asks for the current one', async () => {
    get.mockResolvedValue(profile());
    post.mockResolvedValue(profile({ hasPassword: true }));
    renderWithQuery(<AccountPage />);
    expect(await screen.findByRole('form', { name: 'Set password' })).toBeInTheDocument();
    expect(screen.getByText('alex@example.com')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('Not set')).toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();

    type('New password', 'my first password');
    type('Repeat new password', 'my first passwor');
    press('Save password');
    expect(await screen.findByText('The two passwords are not the same.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    type('Repeat new password', 'my first password');
    press('Save password');
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/auth/password', { newPassword: 'my first password' }),
    );
    expect(await screen.findByRole('form', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
    expect(screen.getByText('Set')).toBeInTheDocument();
  });

  it('changes a password with the current one, and says when that one is wrong', async () => {
    get.mockResolvedValue(profile({ hasPassword: true }));
    renderWithQuery(<AccountPage />);
    await screen.findByRole('form', { name: 'Change password' });
    type('New password', 'a brand new password');
    type('Repeat new password', 'a brand new password');
    press('Save password');
    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    post.mockRejectedValue(
      new ApiError('Current password is wrong.', 'http', 403, 'WRONG_PASSWORD'),
    );
    type('Current password', 'not the password');
    press('Save password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is wrong.');

    post.mockResolvedValue(profile({ hasPassword: true }));
    type('Current password', 'correct horse battery');
    press('Save password');
    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith('/api/auth/password', {
        newPassword: 'a brand new password',
        currentPassword: 'correct horse battery',
      }),
    );
    expect(await screen.findByText('Password saved.')).toBeInTheDocument();
  });
});

describe('deleting the account', () => {
  it('accepts only the email of the account, in any letter case', () => {
    const schema = deleteAccountFormSchema('Alex@Example.com');
    expect(schema.parse({ email: ' ALEX@example.com ' })).toEqual({ email: 'alex@example.com' });
    expect(schema.safeParse({ email: 'sam@example.com' }).success).toBe(false);
    expect(schema.safeParse({ email: '' }).success).toBe(false);
  });

  it('asks for the email first, deletes, and opens the sign-in page', async () => {
    vi.stubGlobal('location', { href: '' });
    get.mockResolvedValue(profile());
    post.mockResolvedValue({ deleted: true });
    renderWithQuery(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/This cannot be undone\./)).toBeInTheDocument();
    expect(dialog.getByText(/Your mails in Gmail stay as they are\./)).toBeInTheDocument();

    fireEvent.click(dialog.getByRole('button', { name: 'Delete account' }));
    expect(await dialog.findByText('Type the email of this account.')).toBeInTheDocument();
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'sam@example.com' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Delete account' }));
    expect(await dialog.findByText('Type the email of this account.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'Alex@example.com' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Delete account' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/auth/delete-account', { email: 'alex@example.com' }),
    );
    await waitFor(() => expect(window.location.href).toBe('/login?deleted=true'));
  });

  it('says so when the account was not deleted, and stays on the page', async () => {
    vi.stubGlobal('location', { href: '' });
    get.mockResolvedValue(profile());
    post.mockRejectedValue(new ApiError('boom', 'http', 500));
    renderWithQuery(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'alex@example.com' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Delete account' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'Your account was not deleted. Try again.',
    );
    expect(window.location.href).toBe('');
  });

  it('is told on the sign-in page afterwards', async () => {
    renderWithQuery(<LoginPage deleted />);
    expect(
      await screen.findByText('Your account and all its data are deleted.'),
    ).toBeInTheDocument();
    cleanup();
    renderWithQuery(<LoginPage />);
    expect(screen.queryByText('Your account and all its data are deleted.')).toBeNull();
  });
});
