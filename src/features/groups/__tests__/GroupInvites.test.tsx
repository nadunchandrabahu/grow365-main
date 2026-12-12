import * as Camera from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Linking, Share } from 'react-native';

import { inviteMessage } from '@/features/groups/components/InviteScreen';
import { usePendingInvite } from '@/features/groups/lib/pendingInvite';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 6.1d: the invite screen (QR code and share), the QR scanner on the Groups tab, and an
// invite link opening the group. Env, the Supabase client, the camera and the share sheet are
// the boundaries; the screens, the link parsing and the query hooks run as written.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));

// The app config as built: the invite link uses the build's scheme.
jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  const constants = actual.default ?? actual;
  return {
    __esModule: true,
    ...actual,
    default: { ...constants, expoConfig: { ...constants.expoConfig, scheme: 'grow365-test' } },
  };
});

const camera = (Camera as unknown as { __mock: CameraMock }).__mock;
type CameraMock = {
  /** The permission prompt (useCameraPermissions' request function). */
  request: jest.Mock;
  setPermission: (status: 'undetermined' | 'granted' | 'denied', canAskAgain?: boolean) => void;
  setAnswer: (answer: 'granted' | 'denied', canAskAgainAfterDeny?: boolean) => void;
};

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

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MINE = {
  id: ID(3),
  name: 'Family Study',
  description: '',
  has_password: false,
  member_count: 4,
  image_path: null,
};
const LOCKED = {
  id: ID(2),
  name: 'Romans Reading Circle',
  description: 'Ask Bob for the password.',
  has_password: true,
  member_count: 1,
  image_path: null,
};
const SCHEME = 'grow365-test';

let fake: ReturnType<typeof createFakeSupabase>;
let myRole: 'owner' | 'admin' | 'member';
let groups: (typeof MINE)[];

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-12-02T12:00:00Z'));
  usePendingInvite.getState().clear();
  jest.mocked(Haptics.impactAsync).mockClear();
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  myRole = 'owner';
  groups = [MINE, LOCKED];
  fake.selectResults.group_members = () => ({
    data: [{ role: myRole, joined_at: '2026-11-20T08:00:00+00:00', group: MINE }],
    error: null,
  });
  fake.selectResults.groups = (call) => {
    const id = call.filters.find(([method, column]) => method === 'eq' && column === 'id')?.[2];
    return { data: call.single ? groups.filter((g) => g.id === id) : groups, error: null };
  };
  fake.selectResults.group_posts = { data: [], error: null };
  fake.rpcResults.group_members = { data: [], error: null };
  fake.rpcResults.group_today = {
    data: [
      { study_id: null, title: null, member_count: 1, completed_count: 0, completed_user_ids: [] },
    ],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Invite people', () => {
  it('shows the owner the group’s QR code and shares its link', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${MINE.id}` });
    expect(
      await screen.findByRole('image', { name: 'QR code to open Family Study in Grow365' }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('group-invite-access')).toHaveTextContent(
      'Your group is open, so anyone with the code or link can join.',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Share an invite link to Family Study' }),
    );
    const url = `${SCHEME}://invite/${MINE.id}`;
    expect(share).toHaveBeenCalledWith({ message: inviteMessage('Family Study', url) });
    expect(inviteMessage('Family Study', url)).toBe(
      `Join “Family Study” on Grow365. Open this link on a phone with the Grow365 app: ${url}`,
    );
  });

  it('reminds an admin that a locked group still asks for its password', async () => {
    myRole = 'admin';
    groups = [{ ...MINE, has_password: true }];
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${MINE.id}` });
    expect(await screen.findByTestId('group-invite-access')).toHaveTextContent(
      'They’ll still need the group’s password to join.',
    );
    expect(screen.getByRole('button', { name: /Share an invite link/ })).toBeOnTheScreen();
  });

  it('says so if the share sheet fails to open', async () => {
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('no activity'));
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${MINE.id}` });
    await fireEvent.press(await screen.findByRole('button', { name: /Share an invite link/ }));
    expect(await screen.findByText('The share sheet didn’t open. Try again.')).toBeOnTheScreen();
  });

  it('gives a member neither the code nor the link', async () => {
    myRole = 'member';
    const share = jest.spyOn(Share, 'share');
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${MINE.id}` });
    expect(
      await screen.findByText('Only the group’s owner and admins can invite people.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('group-invite-qr', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByRole('button', { name: /Share an invite link/ })).toBeNull();
    expect(share).not.toHaveBeenCalled();
  });

  it('says when the group is gone, or the app is offline', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${ID(77)}` });
    expect(await screen.findByText('This group no longer exists.')).toBeOnTheScreen();
  });

  it('says when it can’t load offline', async () => {
    fake.selectResults.groups = {
      data: null,
      error: { message: 'TypeError: Network request failed', code: '', details: '', hint: '' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/invite/${MINE.id}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to invite people.'),
    ).toBeOnTheScreen();
  });
});

describe('Scan a QR code', () => {
  async function openScanner() {
    await renderRouter(APP_ROUTES, { initialUrl: '/groups' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Scan a group’s QR code' }));
    return screen.findByTestId('scan-invite-screen');
  }

  it('asks for the camera as it opens, then opens the group a scanned invite points to', async () => {
    await openScanner();
    await waitFor(() => expect(camera.request).toHaveBeenCalledTimes(1));
    const view = await screen.findByTestId('scan-camera', { includeHiddenElements: true });
    expect(view.props.barcodeScannerSettings).toEqual({ barcodeTypes: ['qr'] });
    await act(async () => {
      view.props.onBarcodeScanned({ type: 'qr', data: `grow365://invite/${LOCKED.id}` });
    });
    // Not a member: the group's page with Join and the password (no automatic join).
    expect(await screen.findByRole('button', { name: 'Join with password' })).toBeOnTheScreen();
    expect(screen.getByText('Romans Reading Circle')).toBeOnTheScreen();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(fake.rpc.mock.calls.filter(([name]) => name === 'join_group')).toEqual([]);
  });

  it('says a foreign code isn’t an invite, and keeps scanning', async () => {
    camera.setPermission('granted');
    await openScanner();
    expect(screen.getByText('Point the camera at a group’s QR code.')).toBeOnTheScreen();
    const view = screen.getByTestId('scan-camera', { includeHiddenElements: true });
    await act(async () => {
      view.props.onBarcodeScanned({ type: 'qr', data: 'https://example.com/menu' });
    });
    expect(await screen.findByRole('alert', { name: undefined })).toHaveTextContent(
      'That QR code isn’t a Grow365 group invite.',
    );
    expect(camera.request).not.toHaveBeenCalled();
    // The same code again changes nothing; an invite still opens its group.
    await act(async () => {
      view.props.onBarcodeScanned({ type: 'qr', data: 'https://example.com/menu' });
      view.props.onBarcodeScanned({ type: 'qr', data: `grow365-preview://invite/${MINE.id}` });
    });
    // A member: the group home.
    expect(await screen.findByTestId('group-home')).toBeOnTheScreen();
  });

  it('opens the group only once, however many frames hold the code', async () => {
    camera.setPermission('granted');
    await openScanner();
    const view = screen.getByTestId('scan-camera', { includeHiddenElements: true });
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        view.props.onBarcodeScanned({ type: 'qr', data: `grow365://invite/${LOCKED.id}` });
      }
    });
    await screen.findByRole('button', { name: 'Join with password' });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it('explains a refused camera and asks again when the phone allows it', async () => {
    camera.setAnswer('denied', true);
    await openScanner();
    expect(await screen.findByTestId('scan-no-camera')).toHaveTextContent(
      'Grow365 uses the camera only to read a group’s QR code. Nothing is recorded or saved.',
    );
    camera.setAnswer('granted');
    await fireEvent.press(screen.getByRole('button', { name: 'Allow the camera' }));
    expect(
      await screen.findByTestId('scan-camera', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });

  it('offers the phone’s Settings once the phone won’t ask again', async () => {
    camera.setPermission('denied', false);
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await openScanner();
    expect(await screen.findByTestId('scan-no-camera')).toHaveTextContent(
      /^Camera access is off for Grow365\. Turn it on in Settings/,
    );
    expect(camera.request).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Open Settings' }));
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('closes back to the Groups tab', async () => {
    camera.setPermission('granted');
    await openScanner();
    await fireEvent.press(screen.getByRole('button', { name: 'Close the scanner' }));
    expect(await screen.findByTestId('groups-screen')).toBeOnTheScreen();
  });
});

describe('An invite link', () => {
  it('opens the group over the tabs once signed in', async () => {
    usePendingInvite.getState().remember(LOCKED.id);
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByRole('button', { name: 'Join with password' })).toBeOnTheScreen();
    expect(usePendingInvite.getState().groupId).toBeNull();
  });

  it('waits while signed out, so it can open after sign-in', async () => {
    fake = createFakeSupabase(null);
    jest.mocked(getSupabase).mockReturnValue(fake.client);
    usePendingInvite.getState().remember(LOCKED.id);
    await renderRouter(APP_ROUTES, { initialUrl: '/' });
    expect(await screen.findByTestId('welcome-screen')).toBeOnTheScreen();
    expect(usePendingInvite.getState().groupId).toBe(LOCKED.id);
  });
});

describe('Group info', () => {
  it.each(['owner', 'admin'] as const)('gives the %s Invite people', async (role) => {
    myRole = role;
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${MINE.id}` });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Invite people with a QR code or link' }),
    );
    expect(await screen.findByTestId('group-invite-qr')).toBeOnTheScreen();
  });

  it('doesn’t give a member Invite people', async () => {
    myRole = 'member';
    await renderRouter(APP_ROUTES, { initialUrl: `/groups/info/${MINE.id}` });
    await screen.findByRole('button', { name: 'Leave group' });
    expect(
      screen.queryByRole('button', { name: 'Invite people with a QR code or link' }),
    ).toBeNull();
  });
});
