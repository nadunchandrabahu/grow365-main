import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as Haptics from 'expo-haptics';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { practiceCountLine } from '@/features/practice/components/DidItSheet';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 6.1f: the "I did it" sheet. Env and the Supabase client are the boundaries; the sheet,
// its form, the query hooks and the error messages are real. The rules are the server's (R13).
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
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

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const STUDY_ID = ID(2);
const PRACTICE_ID = ID(9);
const STUDY_ROW = {
  id: STUDY_ID,
  study_date: '2026-11-29',
  title: 'Walking in the Light',
  cover_path: null,
  express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
  scripture_ref: '1 John 1:5-10',
  reader_mode: 'page',
};
const group = (n: number, name: string) => ({
  role: 'member' as const,
  joined_at: `2026-11-2${n}T08:00:00+00:00`,
  group: { id: ID(n), name, description: '', has_password: false, member_count: 4 },
});
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };
const serverError = (message: string) => ({ message, code: 'P0001', details: '', hint: '' });

let fake: ReturnType<typeof createFakeSupabase>;
let memberships: ReturnType<typeof group>[];

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-29T12:00:00Z'));
  jest.mocked(Haptics.notificationAsync).mockClear();
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  memberships = [group(1, 'Family Study'), group(2, 'Tuesday Men')];
  fake.selectResults.group_members = () => ({ data: memberships, error: null });
  fake.rpcResults.get_study = { data: [STUDY_ROW], error: null };
  fake.rpcResults.record_practice = {
    data: [{ practice_id: PRACTICE_ID, practice_count: 5 }],
    error: null,
  };
  fake.rpcResults.practice_status = {
    data: [{ practice_count: 5, done_today: false, today_study_id: null }],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => jest.restoreAllMocks());

async function openSheet() {
  await renderRouter(APP_ROUTES, { initialUrl: `/study/did-it/${STUDY_ID}` });
  return await screen.findByLabelText('How did you put this into practice? (optional)');
}
const recordCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'record_practice');
const chip = (name: string) => screen.getByRole('checkbox', { name: `Share with ${name}` });

describe('DidItSheet', () => {
  it('names the study and its day, with no group chosen to start with (6.1o)', async () => {
    await openSheet();
    expect(screen.getByRole('header', { name: 'You did it!' })).toBeOnTheScreen();
    expect(screen.getByText('Sunday 29 November')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'It’s saved to your journal. Add how you put “Walking in the Light” into practice, if you like.',
      ),
    ).toBeOnTheScreen();
    expect(
      await screen.findByRole('checkbox', { name: 'Share with Family Study' }),
    ).not.toBeChecked();
    expect(chip('Tuesday Men')).not.toBeChecked();
    expect(screen.getByText('Optional. Tap a group to share it there too.')).toBeOnTheScreen();
    expect(
      screen.getByText('Only you will see this, unless you share it below.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save to journal' })).toBeOnTheScreen();
  });

  it('shares the note with the groups tapped, then lights up with the new count', async () => {
    await openSheet();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Share with Family Study' }));
    await fireEvent.press(chip('Tuesday Men'));
    expect(chip('Family Study')).toBeChecked();
    expect(screen.getByText('You and the groups you choose will see this.')).toBeOnTheScreen();
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      '  I called my sister and said sorry.  ',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save and share with 2 groups' }));
    await waitFor(() => expect(recordCalls()).toHaveLength(1));
    expect(recordCalls()[0]?.[1]).toEqual({
      p_study_id: STUDY_ID,
      p_note: 'I called my sister and said sorry.',
      p_group_ids: [ID(1), ID(2)],
    });
    expect(
      await screen.findByRole('header', { name: 'Saved and shared with 2 groups' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('That’s 5 times you’ve put a study into practice.')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('never offers Lou’s updates, which is read only (6.1l)', async () => {
    memberships = [
      {
        role: 'member',
        joined_at: '2026-11-01T08:00:00+00:00',
        group: {
          id: '00000000-0000-4000-8000-00000000a000',
          name: "Lou's updates",
          description: 'Updates by Lucien Fortier',
          has_password: false,
          member_count: 1240,
          everyone: true,
        },
      } as ReturnType<typeof group>,
      ...memberships,
    ];
    await openSheet();
    expect(
      await screen.findByRole('checkbox', { name: 'Share with Family Study' }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox', { name: "Share with Lou's updates" })).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('a second tap takes a group out again, and with none it stays in the journal only', async () => {
    await openSheet();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Share with Tuesday Men' }));
    expect(chip('Tuesday Men')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Save and share with 1 group' })).toBeOnTheScreen();
    await fireEvent.press(chip('Tuesday Men'));
    expect(chip('Tuesday Men')).not.toBeChecked();
    expect(
      screen.getByText('Only you will see this, unless you share it below.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      'Forgave a friend.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    await waitFor(() => expect(recordCalls()).toHaveLength(1));
    expect(recordCalls()[0]?.[1]).toMatchObject({ p_group_ids: [] });
    expect(await screen.findByRole('header', { name: 'Saved to your journal' })).toBeOnTheScreen();
  });

  it('“See it in your journal” opens it there (6.1o)', async () => {
    fake.rpcResults.journal_feed = {
      data: [
        {
          kind: 'practice',
          id: PRACTICE_ID,
          body: 'Forgave a friend.',
          study_id: STUDY_ID,
          study_title: 'Walking in the Light',
          study_date: '2026-11-29',
          special_label: null,
          created_at: '2026-11-29T12:00:00Z',
          updated_at: '2026-11-29T12:00:00Z',
          shared_groups: [],
        },
      ],
      error: null,
    };
    await openSheet();
    await screen.findByRole('checkbox', { name: 'Share with Family Study' });
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      'Forgave a friend.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'See it in your journal' }));
    await waitFor(() => expect(screen).toHavePathname(`/journal/practice/${PRACTICE_ID}`));
    expect(await screen.findByTestId('journal-practice-note')).toHaveTextContent(
      'Forgave a friend.',
    );
  });

  it('with no group, says it stays private and still counts', async () => {
    memberships = [];
    fake.rpcResults.record_practice = {
      data: [{ practice_id: PRACTICE_ID, practice_count: 1 }],
      error: null,
    };
    await openSheet();
    expect(
      await screen.findByText(
        'You’re not in a group yet, so this stays with you. It still counts.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      'Prayed for my boss.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    expect(await screen.findByText(practiceCountLine(1))).toBeOnTheScreen();
    expect(practiceCountLine(1)).toBe('That’s your first time putting a study into practice.');
  });

  it('says the note is optional inside the box, until the box is tapped', async () => {
    const field = await openSheet();
    expect(field.props.placeholder).toBe('Optional: a few words on how it went');
    await fireEvent(field, 'focus');
    expect(
      screen.getByLabelText('How did you put this into practice? (optional)').props.placeholder,
    ).toBeUndefined();
    await fireEvent(field, 'blur');
    expect(
      screen.getByLabelText('How did you put this into practice? (optional)').props.placeholder,
    ).toBe('Optional: a few words on how it went');
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
  ])('saves with no words when the note is %s (the note is optional)', async (_, text) => {
    await openSheet();
    await screen.findByRole('checkbox', { name: 'Share with Family Study' });
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      text,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    await waitFor(() => expect(recordCalls()).toHaveLength(1));
    expect(recordCalls()[0]?.[1]).toEqual({ p_study_id: STUDY_ID, p_note: '', p_group_ids: [] });
    expect(await screen.findByRole('header', { name: 'Saved to your journal' })).toBeOnTheScreen();
  });

  it.each([
    [serverError('I_DID_IT_LIMIT'), /10 times in the last hour/],
    [serverError('I_DID_IT_TODAY'), /already said “Did it” today/],
    [serverError('BLOCKED_CONTENT'), /words this community doesn’t allow/],
    [serverError('BLOCKED_LINK'), /links to a site that isn’t allowed/],
    [OFFLINE, /You’re offline. Your note is still here/],
  ])('keeps the note and explains a refusal (%#)', async (error, message) => {
    fake.rpcResults.record_practice = { data: null, error };
    await openSheet();
    await screen.findByRole('checkbox', { name: 'Share with Family Study' });
    const field = screen.getByLabelText('How did you put this into practice? (optional)');
    await fireEvent.changeText(field, 'Gave my lunch away.');
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(
      screen.getByLabelText('How did you put this into practice? (optional)').props.value,
    ).toBe('Gave my lunch away.');
    expect(screen.queryByRole('header', { name: /Saved/ })).toBeNull();
  });

  it('names a word that isn’t allowed in the note and keeps Save off (6.1ac)', async () => {
    fake.rpcResults.content_rules = { data: [{ term: 'fuck', match: 'anywhere' }], error: null };
    await openSheet();
    await screen.findByRole('checkbox', { name: 'Share with Family Study' });
    await fireEvent.changeText(
      screen.getByLabelText('How did you put this into practice? (optional)'),
      'fuuuck yes',
    );
    expect(await screen.findByTestId('did-it-note-warning')).toHaveTextContent(
      'Please change “f***”. Words like this aren’t allowed in Grow365.',
    );
    expect(screen.getByRole('button', { name: 'Save to journal' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Save to journal' }));
    expect(recordCalls()).toEqual([]);
  });

  it('says when the groups didn’t load, and can try again', async () => {
    fake.selectResults.group_members = () => ({ data: null, error: OFFLINE });
    await openSheet();
    expect(
      await screen.findByText('Your groups didn’t load, so this would only be saved for you.'),
    ).toBeOnTheScreen();
    fake.selectResults.group_members = () => ({ data: memberships, error: null });
    await fireEvent.press(screen.getByRole('link', { name: 'Load my groups' }));
    expect(
      await screen.findByRole('checkbox', { name: 'Share with Family Study' }),
    ).not.toBeChecked();
  });

  it('says so when the study can’t be opened', async () => {
    fake.rpcResults.get_study = { data: null, error: serverError('STUDY_NOT_ACCESSIBLE') };
    await renderRouter(APP_ROUTES, { initialUrl: `/study/did-it/${STUDY_ID}` });
    expect(await screen.findByText('This study can’t be shared now.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('How did you put this into practice? (optional)')).toBeNull();
  });
});
