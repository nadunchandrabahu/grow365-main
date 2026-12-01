import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import * as draftLib from '@/features/journal/lib/drafts';
import { draftStorageKey } from '@/features/journal/lib/drafts';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 3.2: the Journal tab and the entry editor. Env, the Supabase client, the clock and the
// phone's encrypted storage are the boundaries; the screens, hooks, drafts and rules are real.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
const mockDrafts = new Map<string, string>();
jest.mock('@/features/journal/lib/deviceDrafts', () => ({
  deviceDraftStorage: () => ({
    getItem: async (key: string) => mockDrafts.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockDrafts.set(key, value),
    removeItem: async (key: string) => void mockDrafts.delete(key),
  }),
}));

const VALID_ENV: EnvResult = {
  ok: true,
  env: {
    supabaseUrl: 'http://10.0.2.2:54321',
    supabasePublishableKey: 'sb_publishable_test',
    appEnv: 'local',
    googleWebClientId: null,
    googleIosClientId: null,
  },
};

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY_STUDY = ID(100);
const HOME_ROWS = [
  {
    id: TODAY_STUDY,
    study_date: '2026-11-29',
    relative_day: 0,
    title: 'Walking in the Light',
    cover_path: null,
    express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
    scripture_ref: '1 John 1:5-10',
  },
];
const ENTRIES = [
  {
    id: ID(2),
    body: 'Light and fellowship.\nGod is light; in him there is no darkness.',
    study_id: TODAY_STUDY,
    study_title: 'Walking in the Light',
    study_date: '2026-11-29',
    created_at: '2026-11-29T09:00:00Z',
    updated_at: '2026-11-29T09:00:00Z',
  },
  {
    id: ID(1),
    body: 'A prayer for the week ahead.',
    study_id: null,
    study_title: null,
    study_date: null,
    created_at: '2026-10-30T20:00:00Z',
    updated_at: '2026-10-30T20:00:00Z',
  },
];

let fake: ReturnType<typeof createFakeSupabase>;
const ALICE = fakeSession().user.id;
const draftRecord = () => {
  const raw = mockDrafts.get(draftStorageKey(ALICE));
  return raw ? (JSON.parse(raw) as Record<string, { body: string; studyId: string | null }>) : {};
};
const rpcCalls = (name: string) => fake.rpc.mock.calls.filter(([n]) => n === name);

beforeEach(() => {
  mockDrafts.clear();
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-29T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = { data: HOME_ROWS, error: null };
  fake.rpcResults.list_journal_entries = { data: ENTRIES, error: null };
  fake.rpcResults.create_journal_entry = { data: ID(3), error: null };
  fake.rpcResults.update_journal_entry = { data: null, error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openJournal() {
  await renderRouter(APP_ROUTES, { initialUrl: '/journal' });
  return await screen.findByTestId('journal-screen');
}

async function openEditor(url: string) {
  await renderRouter(APP_ROUTES, { initialUrl: url });
  return await screen.findByTestId('journal-editor-screen');
}

describe('Journal tab', () => {
  it('lists entries newest first, by month, with the day in the margin and the linked study', async () => {
    const journal = await openJournal();
    const list = within(journal);
    expect(await list.findByText('November 2026')).toBeOnTheScreen();
    expect(list.getByText('October 2026')).toBeOnTheScreen();
    const first = list.getByTestId('journal-entry-0');
    expect(first).toHaveAccessibleName('Entry from Sunday 29 November, about Walking in the Light');
    expect(within(first).getByText('29')).toBeOnTheScreen();
    expect(within(first).getByText('Sun')).toBeOnTheScreen();
    // The excerpt reads as one paragraph.
    expect(
      within(first).getByText('Light and fellowship. God is light; in him there is no darkness.'),
    ).toBeOnTheScreen();
    expect(within(first).getByText('Walking in the Light')).toBeOnTheScreen();
    expect(list.getByTestId('journal-entry-1')).toHaveAccessibleName(
      'Entry from Friday 30 October',
    );
    expect(list.getByText('Only you can see your journal.')).toBeOnTheScreen();
  });

  it('invites a first entry when the journal is empty', async () => {
    fake.rpcResults.list_journal_entries = { data: [], error: null };
    const journal = await openJournal();
    expect(await within(journal).findByText('A place to write it down')).toBeOnTheScreen();
    expect(within(journal).queryByTestId('journal-new')).toBeNull();
    await fireEvent.press(within(journal).getByRole('button', { name: 'Write your first entry' }));
    expect(await screen.findByTestId('journal-editor-screen')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'New entry' })).toBeOnTheScreen();
  });

  it('explains when it can’t load offline, and tries again', async () => {
    fake.rpcResults.list_journal_entries = {
      data: null,
      error: { code: '', message: 'TypeError: Network request failed' },
    };
    const journal = await openJournal();
    expect(
      await within(journal).findByText(
        'You’re offline. Connect to the internet to see your journal.',
      ),
    ).toBeOnTheScreen();
    fake.rpcResults.list_journal_entries = { data: ENTRIES, error: null };
    await fireEvent.press(within(journal).getByRole('button', { name: 'Try again' }));
    expect(await within(journal).findByTestId('journal-entry-0')).toBeOnTheScreen();
  });

  it('asks for the next page as the list nears its end', async () => {
    const page = Array.from({ length: 30 }, (_, i) => ({
      ...ENTRIES[1],
      id: ID(200 + i),
      created_at: `2026-11-${String(29 - (i % 28)).padStart(2, '0')}T08:00:00Z`,
    }));
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
      if (name !== 'list_journal_entries')
        return fake.rpcResults[name] ?? { data: null, error: null };
      return { data: args?.p_before_id ? [ENTRIES[1]] : page, error: null };
    });
    const journal = await openJournal();
    await within(journal).findByTestId('journal-entry-0');
    await act(async () => within(journal).getByTestId('journal-list').props.onEndReached());
    await waitFor(() =>
      expect(rpcCalls('list_journal_entries').some(([, a]) => a?.p_before_id === ID(229))).toBe(
        true,
      ),
    );
  });

  it('opens an entry in the editor', async () => {
    const journal = await openJournal();
    await fireEvent.press(await within(journal).findByTestId('journal-entry-0'));
    const editor = await screen.findByTestId('journal-editor-screen');
    expect(within(editor).getByTestId('journal-body')).toHaveDisplayValue(ENTRIES[0]?.body ?? '');
    expect(within(editor).getByRole('header', { name: 'Sunday 29 November' })).toBeOnTheScreen();
  });
});

describe('Journal editor', () => {
  it('writes a new entry: Save waits for words, then creates it and goes back', async () => {
    await openJournal();
    await fireEvent.press(await screen.findByRole('button', { name: 'New entry' }));
    await screen.findByTestId('journal-editor-screen');
    const save = screen.getByTestId('journal-save');
    expect(save).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('journal-body'), '   ');
    expect(screen.getByTestId('journal-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Grace upon grace.');
    expect(screen.getByTestId('journal-save')).toBeEnabled();
    expect(screen.getByTestId('journal-counter')).toHaveTextContent('17 / 10,000');

    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('create_journal_entry', {
        p_body: 'Grace upon grace.',
        p_study_id: undefined,
      }),
    );
    expect(await screen.findByTestId('journal-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('journal-editor-screen')).toBeNull();
    expect(draftRecord()).toEqual({});
  });

  it('links a study the person can open now', async () => {
    await openEditor('/journal/new');
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Notes');
    await fireEvent.press(screen.getByRole('button', { name: 'Link a study' }));
    const option = await screen.findByRole('radio', {
      name: 'Walking in the Light, Today, Sunday 29 November',
    });
    expect(
      screen.getByRole('radio', { name: 'No study, Keep this entry on its own' }),
    ).toBeChecked();
    await fireEvent.press(option);
    expect(
      screen.getByRole('button', { name: 'Linked study: Walking in the Light. Change' }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('create_journal_entry', {
        p_body: 'Notes',
        p_study_id: TODAY_STUDY,
      }),
    );
  });

  it('from the reader, starts linked to that study', async () => {
    await openEditor(`/journal/new?studyId=${TODAY_STUDY}`);
    expect(
      await screen.findByRole('button', { name: 'Linked study: Walking in the Light. Change' }),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'From the reader');
    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('create_journal_entry', {
        p_body: 'From the reader',
        p_study_id: TODAY_STUDY,
      }),
    );
  });

  it('counts down near the 10,000-character limit and stops there', async () => {
    await openEditor('/journal/new');
    const body = screen.getByTestId('journal-body');
    expect(body.props.maxLength).toBe(10_000);
    await fireEvent.changeText(body, 'a'.repeat(9_500));
    expect(screen.getByTestId('journal-counter')).toHaveTextContent('9,500 / 10,000');
    await fireEvent.changeText(body, 'a'.repeat(9_501));
    expect(screen.getByTestId('journal-counter')).toHaveTextContent('499 characters left');
    await fireEvent.changeText(body, 'a'.repeat(10_000));
    expect(screen.getByTestId('journal-counter')).toHaveTextContent('0 characters left');
    expect(screen.getByTestId('journal-save')).toBeEnabled();
  });

  it('keeps unsaved writing as a draft and offers it again, with Discard', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    await openEditor('/journal/new');
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Half a thought');
    await act(async () => jest.advanceTimersByTime(draftLib.draftSaveDelayMs() - 1));
    expect(draftRecord()).toEqual({});
    await act(async () => jest.advanceTimersByTime(1));
    await waitFor(() => expect(draftRecord().new?.body).toBe('Half a thought'));
    jest.useRealTimers();

    // Leave, then come back to a new entry.
    await act(async () => router.back());
    await act(async () => router.push({ pathname: '/journal/[id]', params: { id: 'new' } }));
    expect(await screen.findByTestId('journal-draft-restored')).toHaveTextContent(
      /^Restored your unsaved writing\./,
    );
    expect(screen.getByTestId('journal-body')).toHaveDisplayValue('Half a thought');

    await fireEvent.press(screen.getByRole('link', { name: 'Discard' }));
    expect(screen.getByTestId('journal-body')).toHaveDisplayValue('');
    expect(screen.queryByTestId('journal-draft-restored')).toBeNull();
    await waitFor(() => expect(draftRecord()).toEqual({}));
  });

  it('keeps the words when leaving before the pause ends', async () => {
    // The pause never ends here, so only the save-on-leave can keep the words.
    jest.spyOn(draftLib, 'draftSaveDelayMs').mockReturnValue(60 * 60 * 1000);
    await openJournal();
    await fireEvent.press(await screen.findByRole('button', { name: 'New entry' }));
    await screen.findByTestId('journal-editor-screen');
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Quick note');
    await act(async () => router.back());
    await waitFor(() => expect(screen.queryByTestId('journal-editor-screen')).toBeNull());
    await waitFor(() => expect(draftRecord().new?.body).toBe('Quick note'));
  });

  it('a failed save offline explains and keeps the draft', async () => {
    fake.rpcResults.create_journal_entry = {
      data: null,
      error: { code: '', message: 'TypeError: Network request failed' },
    };
    await openEditor('/journal/new');
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Written offline');
    await fireEvent.press(screen.getByTestId('journal-save'));
    expect(await screen.findByTestId('journal-error')).toHaveTextContent(
      'You’re offline. Your writing is kept on this phone. Save again when you’re connected.',
    );
    expect(screen.getByTestId('journal-editor-screen')).toBeOnTheScreen();
    await waitFor(() => expect(draftRecord().new?.body).toBe('Written offline'));
  });

  it('explains a link the server refuses', async () => {
    fake.rpcResults.create_journal_entry = {
      data: null,
      error: { code: 'P0001', message: 'STUDY_NOT_ACCESSIBLE' },
    };
    await openEditor(`/journal/new?studyId=${TODAY_STUDY}`);
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'x');
    await fireEvent.press(screen.getByTestId('journal-save'));
    expect(await screen.findByTestId('journal-error')).toHaveTextContent(
      'That study can’t be linked now. Choose another study or remove the link.',
    );
  });

  it('edits an entry: Save waits for a change, then updates it (keeping or removing the link)', async () => {
    await openEditor(`/journal/${ID(2)}`);
    expect(screen.getByTestId('journal-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'Revised');
    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('update_journal_entry', {
        p_entry_id: ID(2),
        p_body: 'Revised',
        p_study_id: TODAY_STUDY,
      }),
    );

    await act(async () => router.push({ pathname: '/journal/[id]', params: { id: ID(2) } }));
    await screen.findByTestId('journal-editor-screen');
    await fireEvent.press(screen.getByRole('button', { name: /^Linked study/ }));
    await fireEvent.press(
      screen.getByRole('radio', { name: 'No study, Keep this entry on its own' }),
    );
    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('update_journal_entry', {
        p_entry_id: ID(2),
        p_body: ENTRIES[0]?.body,
        p_study_id: null,
      }),
    );
  });

  it('deletes an entry after confirming', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    await openJournal();
    await fireEvent.press(await screen.findByTestId('journal-entry-1'));
    await screen.findByTestId('journal-editor-screen');
    await fireEvent.press(screen.getByRole('link', { name: 'Delete entry' }));
    expect(alert).toHaveBeenCalledWith(
      'Delete this entry?',
      'It will be removed for good. This can’t be undone.',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    // Cancel does nothing.
    buttons.find((b) => b.text === 'Cancel')?.onPress?.();
    expect(fake.deletes).not.toHaveBeenCalled();
    await act(async () => buttons.find((b) => b.text === 'Delete')?.onPress?.());
    await waitFor(() => expect(fake.deletes).toHaveBeenCalledWith('journal_entries', 'id', ID(1)));
    expect(await screen.findByTestId('journal-screen')).toBeOnTheScreen();
  });

  it('says so when the entry no longer exists', async () => {
    fake.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) =>
      name === 'list_journal_entries' && args?.p_entry_id
        ? { data: [], error: null }
        : (fake.rpcResults[name] ?? { data: null, error: null }),
    );
    await renderRouter(APP_ROUTES, { initialUrl: `/journal/${ID(99)}` });
    expect(await screen.findByText('This entry no longer exists.')).toBeOnTheScreen();
  });
});
