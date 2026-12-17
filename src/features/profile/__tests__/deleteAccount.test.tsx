import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';

import { draftStorageKey } from '@/features/journal/lib/drafts';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 1.5 (SPEC R10). Env and the Supabase client are the boundaries; the screens, mutation,
// notice store, error mapping and route guards are real.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
// The phone's encrypted storage (native boundary) for journal drafts.
const mockDrafts = new Map<string, string>();
jest.mock('@/features/journal/lib/deviceDrafts', () => ({
  deviceDraftStorage: () => ({
    getItem: async (key: string) => mockDrafts.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockDrafts.set(key, value),
    removeItem: async (key: string) => void mockDrafts.delete(key),
  }),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));

const VALID_ENV: EnvResult = {
  ok: true,
  env: {
    supabaseUrl: 'http://10.0.2.2:54321',
    supabasePublishableKey: 'sb_publishable_test',
    appEnv: 'local',
    googleWebClientId: null,
    googleIosClientId: null,
    sentryDsn: null,
  },
};

const DELETED_NOTICE = 'Your account has been deleted.';

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

async function openDeleteScreen() {
  await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
  await fireEvent.press(await screen.findByRole('link', { name: 'Delete account' }));
  expect(await screen.findByRole('header', { name: 'Delete your account' })).toBeOnTheScreen();
}

async function chooseDeleteNow() {
  await fireEvent.press(screen.getByRole('radio', { name: 'Delete everything now' }));
}

async function typeConfirmation(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), text);
}

function deleteButton() {
  return screen.getByRole('button', { name: 'Delete everything now' });
}

describe('delete account', () => {
  it('opens from Profile and, for Delete everything now, explains what goes and that it is permanent', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();

    expect(screen).toHavePathname('/profile/delete-account');
    expect(screen.getByRole('radio', { name: 'Delete everything now' })).toBeChecked();
    expect(screen.getByText(/It can’t be undone/)).toBeOnTheScreen();
    for (const item of [
      'Your profile and photo',
      'Your journal entries',
      'Your saved studies and reading history, including your streak',
      'Your group memberships, messages and questions',
    ]) {
      expect(screen.getByText(item)).toBeOnTheScreen();
    }
  });

  it('keeps the delete button disabled until DELETE is typed', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();
    expect(deleteButton()).toBeDisabled();

    await typeConfirmation('DELET');
    expect(deleteButton()).toBeDisabled();
    await fireEvent.press(deleteButton());
    expect(fake.functions.invoke).not.toHaveBeenCalled();

    await typeConfirmation('DELETE ');
    expect(deleteButton()).toBeEnabled();
  });

  it('accepts DELETE in any letter case, since the keyboard may not capitalise', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('delete');
    expect(deleteButton()).toBeEnabled();
  });

  it('deletes through the server, signs out here, and says so on Welcome', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent(DELETED_NOTICE);
    // The account comes from the session on the server: nothing identifying is sent.
    expect(fake.functions.invoke).toHaveBeenCalledTimes(1);
    expect(fake.functions.invoke).toHaveBeenCalledWith('delete-account', {
      method: 'POST',
      body: { mode: 'now' },
    });
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(fake.functions.invoke.mock.invocationCallOrder[0]).toBeLessThan(
      fake.auth.signOut.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('also removes unsaved journal writing kept on this phone (R10, task 3.2)', async () => {
    const key = draftStorageKey(fakeSession().user.id);
    mockDrafts.set(key, JSON.stringify({ new: { body: 'private', studyId: null, savedAt: 't' } }));
    mockDrafts.set(draftStorageKey('someone-else'), '{}');
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());
    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();
    expect(mockDrafts.has(key)).toBe(false);
    expect(mockDrafts.has(draftStorageKey('someone-else'))).toBe(true);
  });

  it('shows the notice only once', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());
    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByTestId('sign-in-screen')).toBeOnTheScreen();
    await act(async () => router.back());

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByText(DELETED_NOTICE)).toBeNull();
  });

  // The human's report (2026-12-17): after a deletion, Continue with Google / Apple / Facebook skips
  // Create account and Sign in, so the notice outlived the next account's whole visit.
  it('drops the notice once someone signs in, whichever way, so it is gone at their sign-out', async () => {
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());
    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();

    await act(async () => {
      await fake.client.auth.signInWithIdToken({ provider: 'google', token: 'google-id-token' });
    });
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    await act(async () => {
      await fake.client.auth.signOut();
    });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByText(DELETED_NOTICE)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [
      'the server can’t be reached',
      () => new FunctionsFetchError(new TypeError('Network request failed')),
      'Can’t reach the server. Check your connection and try again.',
    ],
    [
      'the session is no longer valid',
      () => new FunctionsHttpError(new Response('{}', { status: 401 })),
      'Your session has ended. Sign in again, then delete your account from Profile.',
    ],
    [
      'the server fails',
      () => new FunctionsHttpError(new Response('{}', { status: 500 })),
      'Your account wasn’t deleted. Try again in a moment.',
    ],
  ])('explains when %s, and stays signed in', async (_case, makeError, message) => {
    fake.functions.invoke.mockResolvedValueOnce({ data: null, error: makeError() });
    await openDeleteScreen();
    await chooseDeleteNow();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(fake.auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('delete-account-screen')).toBeOnTheScreen();
  });

  it('can keep the account and go back to Profile', async () => {
    await openDeleteScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my account' }));

    expect(await screen.findByTestId('profile-screen')).toBeOnTheScreen();
    expect(fake.functions.invoke).not.toHaveBeenCalled();
  });

  it('is only for signed-in people', async () => {
    fake = createFakeSupabase(null);
    jest.mocked(getSupabase).mockReturnValue(fake.client);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/delete-account' });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('delete-account-screen')).toBeNull();
  });
});

const CLOSED_NOTICE =
  'Your account is closed. To restore it, sign in again before the date in your email.';

function closeButton() {
  return screen.getByRole('button', { name: 'Close my account' });
}

describe('close account (6.1aa)', () => {
  it('offers closing first, explains it, and needs no typing', async () => {
    await openDeleteScreen();

    expect(screen.getByRole('radio', { name: 'Close my account' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Delete everything now' })).not.toBeChecked();
    expect(screen.getByText('You’re signed out on every device')).toBeOnTheScreen();
    expect(
      screen.getByText('Your posts and replies are hidden from your groups'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/After 30 days, everything is deleted/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Type DELETE to confirm')).toBeNull();
    expect(closeButton()).toBeEnabled();
  });

  it('closes through the server, signs out here, keeps drafts, and says how to restore', async () => {
    const key = draftStorageKey(fakeSession().user.id);
    mockDrafts.set(key, JSON.stringify({ new: { body: 'private', studyId: null, savedAt: 't' } }));
    await openDeleteScreen();
    await fireEvent.press(closeButton());

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent(CLOSED_NOTICE);
    expect(fake.functions.invoke).toHaveBeenCalledWith('delete-account', {
      method: 'POST',
      body: { mode: 'close' },
    });
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockDrafts.has(key)).toBe(true);
  });

  it('drops the closed notice once another account signs in, so it is gone at their sign-out', async () => {
    await openDeleteScreen();
    await fireEvent.press(closeButton());
    expect(await screen.findByText(CLOSED_NOTICE)).toBeOnTheScreen();

    await act(async () => {
      await fake.client.auth.exchangeCodeForSession('facebook-code');
    });
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    await act(async () => {
      await fake.client.auth.signOut();
    });

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [
      'the server can’t be reached',
      () => new FunctionsFetchError(new TypeError('Network request failed')),
      'Can’t reach the server. Check your connection and try again.',
    ],
    [
      'the session is no longer valid',
      () => new FunctionsHttpError(new Response('{}', { status: 401 })),
      'Your session has ended. Sign in again, then close your account from Profile.',
    ],
    [
      'it was closed already',
      () => new FunctionsHttpError(new Response('{}', { status: 409 })),
      'This account is already closed.',
    ],
    [
      'the server fails',
      () => new FunctionsHttpError(new Response('{}', { status: 500 })),
      'Your account wasn’t closed. Try again in a moment.',
    ],
  ])('explains when %s, and stays signed in', async (_case, makeError, message) => {
    fake.functions.invoke.mockResolvedValueOnce({ data: null, error: makeError() });
    await openDeleteScreen();
    await fireEvent.press(closeButton());

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(fake.auth.signOut).not.toHaveBeenCalled();
  });
});

describe('signing in to a closed account (6.1aa)', () => {
  beforeEach(() => {
    // Deleted at 11:30 UTC on 14 January, already the 15th in Kiritimati (UTC+14).
    Object.assign(fake.profileRow, {
      closed_at: '2026-12-15T11:30:00Z',
      delete_after: '2027-01-14T11:30:00Z',
      timezone: 'Pacific/Kiritimati',
    });
  });

  it('shows only the closed screen, with the day in their time zone', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });

    expect(await screen.findByTestId('account-closed-screen')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Your account is closed' })).toBeOnTheScreen();
    expect(screen.getByText(/on (15 January 2027|January 15, 2027)\./)).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  it('can’t reach the app by link while closed', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByTestId('account-closed-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-screen')).toBeNull();
  });

  it('restores, then opens the app', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Restore my account' }));

    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledWith('restore_account');
    expect(screen.queryByTestId('account-closed-screen')).toBeNull();
  });

  it('says when it is too late, and stays on the closed screen', async () => {
    fake.rpcResults.restore_account = { data: null, error: { message: 'TOO_LATE', code: 'P0001' } };
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Restore my account' }));

    expect(await screen.findByText(/too late to restore this account/)).toBeOnTheScreen();
    expect(screen.getByTestId('account-closed-screen')).toBeOnTheScreen();
  });

  it('keeps it closed: signs out and says how to restore', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Keep it closed' }));

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent(CLOSED_NOTICE);
    expect(fake.rpc).not.toHaveBeenCalledWith('restore_account');
  });

  it('can delete everything now instead, without the close option', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('link', { name: 'Delete everything now' }));

    expect(await screen.findByTestId('delete-account-screen')).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'Close my account' })).toBeNull();
    expect(screen.getByText(/You can delete it now instead/)).toBeOnTheScreen();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());

    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();
    expect(fake.functions.invoke).toHaveBeenCalledWith('delete-account', {
      method: 'POST',
      body: { mode: 'now' },
    });
  });
});
