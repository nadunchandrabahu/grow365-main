import qrcodeGenerator from 'qrcode-generator';

import { redirectSystemPath } from '@/app/+native-intent';
import { qrRuns } from '@/features/groups/components/QrCode';
import {
  APP_SCHEMES,
  inviteGroupIdFromPath,
  inviteUrl,
  isInvitePath,
  parseScannedInvite,
} from '@/features/groups/lib/invite';
import { inviteRedirect, NOT_AN_INVITE } from '@/features/groups/lib/inviteRedirect';
import { usePendingInvite } from '@/features/groups/lib/pendingInvite';

// Task 6.1d: invite links and QR text. Pure functions, plus the deep-link handler's memory.
const GROUP = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

beforeEach(() => {
  usePendingInvite.getState().clear();
});

describe('inviteUrl', () => {
  it('builds an app-only link in the build’s scheme, with a lower-case id', () => {
    expect(inviteUrl('grow365', GROUP)).toBe(`grow365://invite/${GROUP}`);
    expect(inviteUrl('grow365-dev', GROUP.toUpperCase())).toBe(`grow365-dev://invite/${GROUP}`);
  });
});

describe('parseScannedInvite', () => {
  it.each(APP_SCHEMES)('reads an invite in the %s scheme', (scheme) => {
    expect(parseScannedInvite(`${scheme}://invite/${GROUP}`)).toBe(GROUP);
  });

  it('accepts an upper-case id, a trailing slash and stray spaces', () => {
    expect(parseScannedInvite(` grow365://invite/${GROUP.toUpperCase()}/ `)).toBe(GROUP);
    expect(parseScannedInvite(`GROW365://invite/${GROUP}`)).toBe(GROUP);
  });

  it.each([
    ['a web address', `https://grow365.net/invite/${GROUP}`],
    ['another app’s link', `otherapp://invite/${GROUP}`],
    ['a look-alike scheme', `grow365x://invite/${GROUP}`],
    ['plain text', 'Join us on Sunday!'],
    ['an empty code', ''],
    ['not a group id', 'grow365://invite/not-a-group'],
    ['a short id', `grow365://invite/${GROUP.slice(0, 30)}`],
    ['extra path', `grow365://invite/${GROUP}/join`],
    ['a query', `grow365://invite/${GROUP}?auto=join`],
    ['another route', `grow365://groups/${GROUP}`],
    ['the sign-in return', 'grow365://auth/callback?code=abcdefgh'],
    ['two links', `grow365://invite/${GROUP} grow365://invite/${GROUP}`],
    ['far too long', `grow365://invite/${GROUP}${' '.repeat(300)}`],
  ])('ignores %s', (_case, text) => {
    expect(parseScannedInvite(text)).toBeNull();
  });
});

describe('inviteGroupIdFromPath', () => {
  it.each([
    `grow365://invite/${GROUP}`,
    `grow365-preview://invite/${GROUP}/`,
    `/invite/${GROUP}`,
    `invite/${GROUP}`,
    `/invite/${GROUP}?utm=share#top`,
  ])('reads %s', (path) => {
    expect(inviteGroupIdFromPath(path)).toBe(GROUP);
  });

  it.each([
    '/invite',
    '/invite/',
    '/invite/123',
    `/invite/${GROUP}/join`,
    `/groups/${GROUP}`,
    '/auth/callback?code=abcdefgh',
    '/',
  ])('gives null for %s', (path) => {
    expect(inviteGroupIdFromPath(path)).toBeNull();
  });

  it('tells invite-shaped links (valid or not) from everything else', () => {
    expect(isInvitePath(`grow365://invite/${GROUP}`)).toBe(true);
    expect(isInvitePath('/invite/123')).toBe(true);
    expect(isInvitePath('/INVITE')).toBe(true);
    expect(isInvitePath('/invites')).toBe(false);
    expect(isInvitePath('/invitations/x')).toBe(false);
    expect(isInvitePath('/groups')).toBe(false);
    expect(isInvitePath('/')).toBe(false);
  });
});

describe('inviteRedirect and +native-intent', () => {
  it('remembers an invite and opens the app at its start on a cold start', () => {
    expect(redirectSystemPath({ path: `grow365://invite/${GROUP}`, initial: true })).toBe('/');
    expect(usePendingInvite.getState().groupId).toBe(GROUP);
  });

  it('remembers an invite without moving the open app (the opener takes it from there)', () => {
    expect(redirectSystemPath({ path: `/invite/${GROUP}`, initial: false })).toBeNull();
    expect(usePendingInvite.getState().groupId).toBe(GROUP);
  });

  it('drops a malformed invite quietly: nothing remembered, no missing page', () => {
    expect(redirectSystemPath({ path: 'grow365://invite/oops', initial: true })).toBe('/');
    expect(redirectSystemPath({ path: '/invite/oops', initial: false })).toBeNull();
    expect(usePendingInvite.getState().groupId).toBeNull();
  });

  it('a newer invite replaces one that hasn’t opened yet', () => {
    const other = '11111111-2222-4333-8444-555555555555';
    redirectSystemPath({ path: `/invite/${GROUP}`, initial: false });
    redirectSystemPath({ path: `/invite/${other}`, initial: false });
    expect(usePendingInvite.getState().groupId).toBe(other);
  });

  it('leaves other links to the router, and the sign-in return to the browser sheet', () => {
    expect(inviteRedirect({ path: `/groups/${GROUP}`, initial: false })).toBe(NOT_AN_INVITE);
    expect(redirectSystemPath({ path: `/groups/${GROUP}`, initial: false })).toBe(
      `/groups/${GROUP}`,
    );
    expect(
      redirectSystemPath({ path: 'grow365://auth/callback?code=abcdefgh', initial: false }),
    ).toBeNull();
    expect(usePendingInvite.getState().groupId).toBeNull();
  });
});

describe('qrRuns', () => {
  it('draws exactly the code’s dark squares, and an invite fits a small code', () => {
    const value = inviteUrl('grow365-preview', GROUP);
    const { size, runs } = qrRuns(value);
    const qr = qrcodeGenerator(0, 'M');
    qr.addData(value, 'Byte');
    qr.make();
    expect(size).toBe(qr.getModuleCount());
    // Version 3 or 4 (29 or 33 squares a side): easy to scan from arm's length.
    expect(size).toBeLessThanOrEqual(33);
    const drawn = new Set<string>();
    for (const run of runs) {
      expect(run.length).toBeGreaterThan(0);
      for (let i = 0; i < run.length; i++) drawn.add(`${run.row},${run.col + i}`);
    }
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        expect(drawn.has(`${row},${col}`)).toBe(qr.isDark(row, col));
      }
    }
  });
});
