import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { answerDialog, expectDialog } from '@/test/confirmDialog';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 5.1: the full Profile header and Edit profile (name and photo). The photo picker and the
// image manipulator are native, so they're mocked at the module boundary; the avatar pipeline
// (crop, resize, size check), upload, profile update and old-file clean-up all run for real
// against the fake Supabase client.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));
jest.mock('expo-crypto', () => ({
  ...jest.requireActual('expo-crypto'),
  randomUUID: jest.fn(() => '11111111-2222-4333-8444-555555555555'),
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

const USER_ID = fakeSession().user.id;
const OLD_PATH = `${USER_ID}/old.jpg`;
const NEW_PATH = `${USER_ID}/11111111-2222-4333-8444-555555555555.jpg`;
const OFFLINE = { message: 'TypeError: Network request failed', code: '' };

let fake: ReturnType<typeof createFakeSupabase>;

/** The manipulator renders whatever it's asked to and saves a JPEG of `bytes` bytes. */
function mockManipulator(bytes = 60_000) {
  jest.mocked(ImageManipulator.manipulate).mockImplementation(((input: unknown) => {
    let size =
      typeof input === 'string'
        ? { width: 1000, height: 800 }
        : (input as { width: number; height: number });
    const context = {
      crop: (rect: { width: number; height: number }) => {
        size = rect;
        return context;
      },
      resize: (target: { width: number; height: number }) => {
        size = target;
        return context;
      },
      renderAsync: async () => ({
        ...size,
        saveAsync: async () => ({
          uri: 'file:///cache/avatar.jpg',
          ...size,
          base64: Buffer.alloc(bytes, 1).toString('base64'),
        }),
      }),
    };
    return context;
  }) as unknown as typeof ImageManipulator.manipulate);
}

function pickerReturns(result: ImagePicker.ImagePickerResult) {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue(result);
}

const PICKED: ImagePicker.ImagePickerResult = {
  canceled: false,
  assets: [{ uri: 'file:///picked.jpg', width: 1000, height: 800 }],
};

/**
 * Holds the profile read until the returned function runs, to see what shows while it loads.
 * Seen on the Pixel (2026-12-01): after a rename, a cold start showed the sign-up name first.
 */
function holdProfileRead() {
  const answer = fake.selects.getMockImplementation();
  if (!answer) throw new Error('the fake has no select answer');
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  fake.selects.mockImplementation(async (call) => {
    if (call.table === 'profiles' && call.columns.includes('display_name')) await gate;
    return answer(call);
  });
  return () => act(async () => release());
}

function profileUpdates() {
  return fake.updates.mock.calls.map(([call]) => call).filter((c) => c.table === 'profiles');
}

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  jest.mocked(getSupabase).mockReturnValue(fake.client);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockReset();
  mockManipulator();
});

describe('Profile header (task 5.1)', () => {
  it('shows the photo, name, email, both streaks, member since and timezone', async () => {
    Object.assign(fake.profileRow, {
      display_name: 'Alice Smith',
      timezone: 'Asia/Colombo',
      avatar_path: OLD_PATH,
      created_at: '2026-11-01T08:00:00Z',
    });
    fake.rpcResults.get_my_streak = {
      data: [{ current: 1, longest: 30, today_completed: true }],
      error: null,
    };

    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByRole('header', { name: 'Alice Smith' })).toBeOnTheScreen();
    expect(screen.getByText('alice@test.local')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Current streak, 1 day')).toBeOnTheScreen();
    expect(screen.getByLabelText('Longest streak, 30 days')).toBeOnTheScreen();
    expect(screen.getByLabelText('Member since: November 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Timezone: Asia/Colombo')).toBeOnTheScreen();
  });

  it('never shows the sign-up name while the saved one loads', async () => {
    Object.assign(fake.profileRow, { display_name: 'Alice Brown' });
    const release = holdProfileRead();

    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByTestId('profile-name-loading')).toHaveProp(
      'accessibilityLabel',
      'Loading your name',
    );
    expect(screen.getByText('alice@test.local')).toBeOnTheScreen();
    expect(screen.queryByText('Alice')).toBeNull();
    expect(screen.queryByText('A', { includeHiddenElements: true })).toBeNull();

    await release();

    expect(await screen.findByRole('header', { name: 'Alice Brown' })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Loading your name')).toBeNull();
  });

  it('falls back to the sign-up name, and offers Try again when the profile is offline', async () => {
    fake.selectResults.profiles = { data: null, error: OFFLINE };

    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });

    expect(await screen.findByRole('header', { name: 'Alice' })).toBeOnTheScreen();
    expect(
      await screen.findByText(
        'You’re offline, so your profile details can’t load. Connect, then try again.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Timezone/)).toBeNull();

    fake.selectResults.profiles = () => ({ data: [{ ...fake.profileRow }], error: null });
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('Timezone: UTC')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-load-error')).toBeNull();
  });
});

describe('Home (task 5.1)', () => {
  it('greets with the saved name and shows the photo on the profile button', async () => {
    Object.assign(fake.profileRow, { display_name: 'Alice Brown', avatar_path: OLD_PATH });

    await renderRouter(APP_ROUTES, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: /, Alice Brown$/ })).toBeOnTheScreen();
    expect(within(screen.getByTestId('home-screen')).getByText('Alice Brown')).toBeOnTheScreen();
    expect(
      screen.getByTestId('home-profile-photo', { includeHiddenElements: true }).props.source,
    ).toEqual([{ uri: `https://storage.test/object/public/avatars/${OLD_PATH}` }]);
  });

  it('never greets with the sign-up name while the saved one loads', async () => {
    Object.assign(fake.profileRow, { display_name: 'Alice Brown' });
    const release = holdProfileRead();

    await renderRouter(APP_ROUTES, { initialUrl: '/' });

    expect(await screen.findByTestId('home-name-loading')).toBeOnTheScreen();
    expect(
      screen.getByRole('header', {
        name: /^Good (morning|afternoon|evening), loading your name$/,
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Alice/)).toBeNull();
    expect(screen.queryByText('A')).toBeNull();

    await release();

    expect(await screen.findByRole('header', { name: /, Alice Brown$/ })).toBeOnTheScreen();
    expect(screen.queryByTestId('home-name-loading')).toBeNull();
  });

  it('greets with the sign-up name when the profile is offline', async () => {
    fake.selectResults.profiles = { data: null, error: OFFLINE };

    await renderRouter(APP_ROUTES, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: /, Alice$/ })).toBeOnTheScreen();
    expect(screen.getByText('A')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-name-loading')).toBeNull();
  });

  it('shows the initial when there is no photo', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/' });

    expect(await screen.findByText('A')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-profile-photo', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Edit profile: name (task 5.1)', () => {
  it('opens from Profile and saves a trimmed name, which Profile then shows', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('link', { name: 'Edit profile' }));
    expect(screen).toHavePathname('/profile/edit');

    const field = await screen.findByLabelText('Name');
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
    await fireEvent.changeText(field, '  Alice   Brown ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Name saved.')).toBeOnTheScreen();
    // The form trims the ends; the server collapses inner spaces (normalise_display_name).
    expect(profileUpdates()).toEqual([
      expect.objectContaining({
        patch: { display_name: 'Alice   Brown' },
        filters: expect.arrayContaining([['eq', 'id', USER_ID]]),
      }),
    ]);
  });

  it('names a word that isn’t allowed and keeps Save off (6.1ac)', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'bitch', match: 'prefix' }], error: null };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'B!tchy Bob');
    expect(
      await screen.findByText('Please change “b****”. Words like this aren’t allowed in Grow365.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
    expect(profileUpdates()).toEqual([]);
  });

  it('checks the name before sending it', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.changeText(await screen.findByLabelText('Name'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Enter your name.')).toBeOnTheScreen();
    expect(profileUpdates()).toEqual([]);
  });

  it.each([
    [
      { message: 'INVALID_DISPLAY_NAME', code: 'P0001' },
      'Use 1 to 40 letters, numbers or punctuation.',
    ],
    [
      { message: 'BLOCKED_CONTENT', code: 'P0001' },
      'Your name includes words this community doesn’t allow. Choose another name.',
    ],
    [
      { message: 'BLOCKED_LINK', code: 'P0001' },
      'Names can’t include links to sites that aren’t allowed. Choose another name.',
    ],
    [OFFLINE, 'You’re offline. Connect, then save your name again.'],
    [{ message: 'boom', code: 'XX000' }, 'Your name wasn’t saved. Try again.'],
  ])('explains a failed save (%o)', async (error, message) => {
    fake.updateResults.profiles = () => ({ data: null, error });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Alice B');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText(message)).toBeOnTheScreen();
  });

  it('shows Try again when the profile cannot load', async () => {
    fake.selectResults.profiles = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    expect(
      await screen.findByText('You’re offline. Connect to the internet to edit your profile.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });
});

describe('Edit profile: how often the name changes (6.1ao)', () => {
  const status = (row: Record<string, unknown>) => {
    fake.rpcResults.name_change_status = { data: [row], error: null };
  };
  const statusCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'name_change_status');

  it('tells a new account it has two changes in its first 28 days', async () => {
    status({ allowed: true, changes_left: 2, next_change_at: null, first_month: true });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    expect(
      await screen.findByText(
        'Up to 40 characters. You can change your name twice in your first 28 days, then once every 40 days.',
      ),
    ).toBeOnTheScreen();
  });

  it('counts down in the first month, and asks again after a save', async () => {
    status({ allowed: true, changes_left: 1, next_change_at: null, first_month: true });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    expect(
      await screen.findByText(
        'Up to 40 characters. You can change your name once more in your first 28 days, then once every 40 days.',
      ),
    ).toBeOnTheScreen();
    const before = statusCalls().length;

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Alice B');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Name saved.')).toBeOnTheScreen();
    await waitFor(() => expect(statusCalls().length).toBeGreaterThan(before));
  });

  it('after the first month, says once every 40 days', async () => {
    status({ allowed: true, changes_left: 1, next_change_at: null, first_month: false });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    expect(
      await screen.findByText('Up to 40 characters. You can change your name once every 40 days.'),
    ).toBeOnTheScreen();
  });

  it('locks the name until the next change opens, and says when', async () => {
    status({
      allowed: false,
      changes_left: 0,
      next_change_at: '2027-01-26T12:00:00+00:00',
      first_month: false,
    });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    expect(
      await screen.findByText('You can change your name again on 26 January 2027.'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Name')).toHaveProp('editable', false);
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
  });

  it('explains a save the server refuses as too soon', async () => {
    fake.updateResults.profiles = () => ({
      data: null,
      error: { message: 'NAME_CHANGE_LIMIT', code: 'P0001' },
    });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Alice B');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));

    expect(
      await screen.findByText('You’ve changed your name recently, so it can’t change again yet.'),
    ).toBeOnTheScreen();
  });

  it('keeps the plain hint when the limit can’t be loaded (the server still checks)', async () => {
    fake.rpcResults.name_change_status = { data: null, error: OFFLINE };
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });
    expect(await screen.findByText('Up to 40 characters.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Name')).not.toHaveProp('editable', false);
  });
});

describe('Edit profile: photo (task 5.1, R8)', () => {
  it('picks a square photo, uploads it under a new path, saves it and removes the old file', async () => {
    fake.profileRow.avatar_path = OLD_PATH;
    pickerReturns(PICKED);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Change photo' }));

    expect(await screen.findByText('Photo saved.')).toBeOnTheScreen();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] }),
    );
    expect(fake.uploads).toHaveBeenCalledTimes(1);
    const [bucket, path, body, options] = fake.uploads.mock.calls[0];
    expect([bucket, path]).toEqual(['avatars', NEW_PATH]);
    expect((body as ArrayBuffer).byteLength).toBe(60_000);
    expect(options).toEqual(expect.objectContaining({ contentType: 'image/jpeg', upsert: false }));
    expect(profileUpdates().map((c) => c.patch)).toEqual([{ avatar_path: NEW_PATH }]);
    expect(fake.removes).toHaveBeenCalledWith('avatars', [OLD_PATH]);
    expect(screen.getByLabelText('Your profile photo')).toBeOnTheScreen();
  });

  it('does nothing when the picker is cancelled', async () => {
    pickerReturns({ canceled: true, assets: null });
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Choose photo' }));

    await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled());
    expect(fake.uploads).not.toHaveBeenCalled();
    expect(screen.queryByTestId('edit-profile-photo-message')).toBeNull();
  });

  it('refuses a photo that stays over 1 MB, without uploading', async () => {
    mockManipulator(1_048_577);
    pickerReturns(PICKED);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Choose photo' }));

    expect(
      await screen.findByText('That photo is too large. Choose a different one.'),
    ).toBeOnTheScreen();
    expect(fake.uploads).not.toHaveBeenCalled();
  });

  it('explains an offline upload and leaves the profile alone', async () => {
    fake.uploads.mockResolvedValueOnce({ data: null, error: OFFLINE });
    pickerReturns(PICKED);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Choose photo' }));

    expect(
      await screen.findByText('You’re offline. Connect, then choose the photo again.'),
    ).toBeOnTheScreen();
    expect(profileUpdates()).toEqual([]);
  });

  it('removes the new file again when the profile cannot point at it', async () => {
    fake.profileRow.avatar_path = OLD_PATH;
    fake.updateResults.profiles = () => ({ data: null, error: { message: 'boom', code: 'XX000' } });
    pickerReturns(PICKED);
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Change photo' }));

    expect(await screen.findByText('Your photo wasn’t saved. Try again.')).toBeOnTheScreen();
    expect(fake.removes).toHaveBeenCalledWith('avatars', [NEW_PATH]);
    expect(fake.removes).not.toHaveBeenCalledWith('avatars', [OLD_PATH]);
  });

  it('removes the photo after confirming, and deletes the file', async () => {
    fake.profileRow.avatar_path = OLD_PATH;
    await renderRouter(APP_ROUTES, { initialUrl: '/profile/edit' });

    await fireEvent.press(await screen.findByRole('link', { name: 'Remove photo' }));
    await expectDialog('Remove your photo?');
    expect(profileUpdates()).toEqual([]);

    await answerDialog('Remove');

    expect(await screen.findByText('Photo removed.')).toBeOnTheScreen();
    expect(profileUpdates().map((c) => c.patch)).toEqual([{ avatar_path: null }]);
    expect(fake.removes).toHaveBeenCalledWith('avatars', [OLD_PATH]);
    // The saved profile reaches the screen on React Query's next notification tick.
    expect(await screen.findByLabelText('No profile photo yet')).toBeOnTheScreen();
  });
});
