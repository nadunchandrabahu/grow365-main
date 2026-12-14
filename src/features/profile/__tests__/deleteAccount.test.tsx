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

async function typeConfirmation(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), text);
}

function deleteButton() {
  return screen.getByRole('button', { name: 'Delete my account' });
}

describe('delete account', () => {
  it('opens from Profile and explains what is deleted and that it is permanent', async () => {
    await openDeleteScreen();

    expect(screen).toHavePathname('/profile/delete-account');
    expect(screen.getByText(/permanently deletes your Grow365 account/)).toBeOnTheScreen();
    expect(screen.getByText(/can’t be undone/)).toBeOnTheScreen();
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
    await typeConfirmation('delete');
    expect(deleteButton()).toBeEnabled();
  });

  it('deletes through the server, signs out here, and says so on Welcome', async () => {
    await openDeleteScreen();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent(DELETED_NOTICE);
    // The account comes from the session on the server: nothing identifying is sent.
    expect(fake.functions.invoke).toHaveBeenCalledTimes(1);
    expect(fake.functions.invoke).toHaveBeenCalledWith('delete-account', { method: 'POST' });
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
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());
    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();
    expect(mockDrafts.has(key)).toBe(false);
    expect(mockDrafts.has(draftStorageKey('someone-else'))).toBe(true);
  });

  it('shows the notice only once', async () => {
    await openDeleteScreen();
    await typeConfirmation('DELETE');
    await fireEvent.press(deleteButton());
    expect(await screen.findByText(DELETED_NOTICE)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByTestId('sign-in-screen')).toBeOnTheScreen();
    await act(async () => router.back());

    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(screen.queryByText(DELETED_NOTICE)).toBeNull();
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
