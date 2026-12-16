import {
  discoverFilter,
  memberCountLabel,
  shouldRetryGroups,
  toGroups,
  toMyGroups,
} from '@/features/groups/api/groups';
import { initialOf } from '@/features/groups/components/GroupRow';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import {
  joinResultMessage,
  RATE_LIMITED_MESSAGE,
  WRONG_PASSWORD_MESSAGE,
} from '@/features/groups/components/JoinGroupSheet';
import {
  charCount,
  createGroupSchema,
  joinPasswordSchema,
  reportSchema,
  utf8Bytes,
  type CreateGroupValues,
} from '@/features/groups/schemas';
import {
  createGroupErrorMessage,
  GROUPS_OFFLINE,
  joinGroupErrorMessage,
  reportErrorMessage,
} from '@/lib/errors';

// Task 4.2: the Groups tab's pure pieces: rows from the server, the Discover search filter, form
// rules mirroring R5 and the server checks, and the words for each SPEC §6 error.

const ID = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const GROUP = {
  id: ID,
  name: 'Morning Psalms',
  description: 'A psalm a day',
  has_password: false,
  member_count: 3,
};
const url = (path: string) => `https://cdn.test/${path}`;
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };
const server = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });

describe('rows from the server', () => {
  it('maps groups and memberships, and refuses unexpected shapes', () => {
    expect(toGroups([GROUP], url)).toEqual([
      {
        id: ID,
        name: 'Morning Psalms',
        description: 'A psalm a day',
        hasPassword: false,
        memberCount: 3,
        imagePath: null,
        imageUrl: null,
        everyone: false,
      },
    ]);
    expect(
      toMyGroups([{ role: 'owner', joined_at: '2026-11-30T08:00:00+00:00', group: GROUP }], url),
    ).toEqual([
      expect.objectContaining({ id: ID, role: 'owner', joinedAt: '2026-11-30T08:00:00+00:00' }),
    ]);
    expect(() => toGroups([{ ...GROUP, member_count: '3' }], url)).toThrow();
    expect(toMyGroups([{ role: 'admin', joined_at: 'x', group: GROUP }], url)[0]?.role).toBe(
      'admin',
    );
    // A role from a newer server reads as a member instead of breaking the list (6.1b).
    expect(toMyGroups([{ role: 'moderator', joined_at: 'x', group: GROUP }], url)[0]?.role).toBe(
      'member',
    );
    expect(() => toMyGroups([{ role: 'member', joined_at: 'x', group: null }], url)).toThrow();
  });

  it('reads the everyone’s group, and lists it first in My groups (6.1l)', () => {
    const LOU = { ...GROUP, id: '00000000-0000-4000-8000-00000000a000', everyone: true };
    expect(toGroups([LOU], url)[0]?.everyone).toBe(true);
    // A server without the column reads as an ordinary group.
    expect(toGroups([GROUP], url)[0]?.everyone).toBe(false);
    const mine = toMyGroups(
      [
        { role: 'owner', joined_at: '2026-12-01T08:00:00Z', group: GROUP },
        { role: 'member', joined_at: '2026-11-01T08:00:00Z', group: LOU },
        { role: 'member', joined_at: '2026-10-01T08:00:00Z', group: { ...GROUP, id: ID2 } },
      ],
      url,
    );
    expect(mine.map((group) => group.id)).toEqual([LOU.id, ID, ID2]);
  });

  it('gives a group with a picture its public URL, and one without none (6.1c)', () => {
    const path = `${ID}/00000000-0000-4000-8000-0000000000aa.jpg`;
    expect(toGroups([{ ...GROUP, image_path: path }], url)[0]).toEqual(
      expect.objectContaining({ imagePath: path, imageUrl: `https://cdn.test/${path}` }),
    );
    expect(toGroups([{ ...GROUP, image_path: null }], url)[0]?.imageUrl).toBeNull();
    expect(
      toMyGroups(
        [{ role: 'member', joined_at: 'x', group: { ...GROUP, image_path: path } }],
        url,
      )[0]?.imageUrl,
    ).toBe(`https://cdn.test/${path}`);
  });

  it('counts members in words', () => {
    expect(memberCountLabel(1)).toBe('1 member');
    expect(memberCountLabel(0)).toBe('0 members');
    expect(memberCountLabel(200)).toBe('200 members');
  });

  it('retries once, but not when offline', () => {
    expect(shouldRetryGroups(0, server('X'))).toBe(true);
    expect(shouldRetryGroups(1, server('X'))).toBe(false);
    expect(shouldRetryGroups(0, OFFLINE)).toBe(false);
  });
});

describe('the Discover search filter', () => {
  it('is null for an empty search', () => {
    expect(discoverFilter('')).toBeNull();
    expect(discoverFilter('   ')).toBeNull();
    expect(discoverFilter('**')).toBeNull();
  });

  it('matches the words anywhere in the name or description, ignoring case', () => {
    expect(discoverFilter('  morning   psalms ')).toBe(
      'name.ilike."*morning psalms*",description.ilike."*morning psalms*"',
    );
  });

  it('treats LIKE wildcards as plain characters', () => {
    expect(discoverFilter('100%')).toBe('name.ilike."*100\\\\%*",description.ilike."*100\\\\%*"');
    expect(discoverFilter('a_b')).toContain('"*a\\\\_b*"');
  });

  it('quotes commas, dots, brackets and quotes so they can’t end the filter', () => {
    expect(discoverFilter('Romans, ch. 1 (v)')).toBe(
      'name.ilike."*Romans, ch. 1 (v)*",description.ilike."*Romans, ch. 1 (v)*"',
    );
    expect(discoverFilter('say "hi"')).toContain('"*say \\"hi\\"*"');
    expect(discoverFilter('back\\slash')).toContain('"*back\\\\\\\\slash*"');
  });

  it('drops PostgREST’s own wildcard', () => {
    expect(discoverFilter('ps*alm')).toBe('name.ilike."*ps alm*",description.ilike."*ps alm*"');
  });
});

describe('route params and row details', () => {
  it('accepts only a uuid as a group id', () => {
    expect(groupIdParam(ID)).toBe(ID);
    expect(groupIdParam('new')).toBeNull();
    expect(groupIdParam(undefined)).toBeNull();
    expect(groupIdParam([ID])).toBeNull();
  });

  it('marks a row with the first letter of the name', () => {
    expect(initialOf('morning psalms')).toBe('M');
    expect(initialOf('  ēast ')).toBe('Ē');
    expect(initialOf('😀 Joy')).toBe('😀');
  });
});

describe('the new-group form (R5)', () => {
  const values = (over: Partial<CreateGroupValues> = {}): CreateGroupValues => ({
    name: 'Morning Psalms',
    description: '',
    usePassword: false,
    password: '',
    confirmPassword: '',
    ...over,
  });
  const errors = (over: Partial<CreateGroupValues>) => {
    const result = createGroupSchema.safeParse(values(over));
    return result.success
      ? {}
      : Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]));
  };

  it('accepts a name of 3 to 50 characters after trimming, and trims what it sends', () => {
    expect(createGroupSchema.parse(values({ name: '  Abc  ', description: '  hi  ' }))).toEqual(
      expect.objectContaining({ name: 'Abc', description: 'hi' }),
    );
    expect(errors({ name: 'x'.repeat(50) })).toEqual({});
    expect(errors({ name: ' ab ' })).toEqual({ name: 'Use at least 3 characters.' });
    expect(errors({ name: 'x'.repeat(51) })).toEqual({ name: 'Use 50 characters or fewer.' });
    expect(errors({ name: 'Bad\u0007name' })).toEqual({
      name: 'Use letters, numbers and punctuation only.',
    });
  });

  it('counts characters like Postgres does, so emoji count once', () => {
    expect(charCount('😀😀😀')).toBe(3);
    expect(errors({ name: '😀😀😀' })).toEqual({});
    expect(errors({ name: '😀'.repeat(50) })).toEqual({});
  });

  it('allows a description of up to 500 characters', () => {
    expect(errors({ description: 'x'.repeat(500) })).toEqual({});
    expect(errors({ description: 'x'.repeat(501) })).toEqual({
      description: 'Use 500 characters or fewer.',
    });
  });

  it('ignores the password fields unless a password is wanted', () => {
    expect(errors({ usePassword: false, password: 'x', confirmPassword: 'y' })).toEqual({});
  });

  it('wants a password of at least 6 characters, typed twice the same', () => {
    expect(errors({ usePassword: true, password: 'secret', confirmPassword: 'secret' })).toEqual(
      {},
    );
    expect(errors({ usePassword: true, password: 'short', confirmPassword: 'short' })).toEqual({
      password: 'Use at least 6 characters.',
    });
    expect(errors({ usePassword: true, password: 'secret1', confirmPassword: 'secret2' })).toEqual({
      confirmPassword: 'The passwords don’t match.',
    });
  });

  it('refuses a password bcrypt would cut short (over 72 bytes)', () => {
    expect(utf8Bytes('abc')).toBe(3);
    expect(utf8Bytes('é')).toBe(2);
    expect(utf8Bytes('€')).toBe(3);
    expect(utf8Bytes('😀')).toBe(4);
    const ok = 'x'.repeat(72);
    expect(errors({ usePassword: true, password: ok, confirmPassword: ok })).toEqual({});
    const long = 'é'.repeat(37); // 37 characters, 74 bytes
    expect(errors({ usePassword: true, password: long, confirmPassword: long })).toEqual({
      password: 'That password is too long. Use a shorter one.',
    });
  });

  it('asks for something in the password sheet and the report', () => {
    expect(joinPasswordSchema.safeParse({ password: '' }).success).toBe(false);
    expect(joinPasswordSchema.safeParse({ password: ' x ' }).success).toBe(true);
    expect(reportSchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(reportSchema.parse({ reason: '  spam  ' })).toEqual({ reason: 'spam' });
    expect(reportSchema.safeParse({ reason: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('words for the server’s answers (SPEC §6)', () => {
  it('explains a join that didn’t happen', () => {
    expect(joinResultMessage('WRONG_PASSWORD')).toBe(WRONG_PASSWORD_MESSAGE);
    expect(joinResultMessage('RATE_LIMITED')).toBe(RATE_LIMITED_MESSAGE);
    expect(RATE_LIMITED_MESSAGE).toMatch(/15 minutes/);
    expect(joinResultMessage('JOINED')).toBeNull();
    expect(joinResultMessage(null)).toBeNull();
  });

  it('maps create_group errors', () => {
    expect(createGroupErrorMessage(server('GROUP_LIMIT'))).toMatch(/already own 5 groups/);
    expect(createGroupErrorMessage(server('INVALID_INPUT'))).toMatch(/Check the name/);
    expect(createGroupErrorMessage(OFFLINE)).toBe(GROUPS_OFFLINE);
    expect(createGroupErrorMessage(server('something internal'))).toBe(
      'We couldn’t create the group. Try again.',
    );
  });

  it('maps join_group errors', () => {
    expect(joinGroupErrorMessage(server('GROUP_FULL'))).toMatch(/200 members/);
    expect(joinGroupErrorMessage(server('NOT_FOUND'))).toBe('This group no longer exists.');
    expect(joinGroupErrorMessage(OFFLINE)).toBe(GROUPS_OFFLINE);
    expect(joinGroupErrorMessage(new Error('x'))).toBe('We couldn’t join the group. Try again.');
  });

  it('maps report_content errors', () => {
    expect(reportErrorMessage(server('NOT_FOUND'))).toBe('This has already been removed.');
    expect(reportErrorMessage(server('INVALID_INPUT'))).toMatch(/500 characters/);
    expect(reportErrorMessage(OFFLINE)).toBe(GROUPS_OFFLINE);
    expect(reportErrorMessage(null)).toBe('We couldn’t send your report. Try again.');
  });
});
