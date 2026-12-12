import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 3.3: My Studies, the Journal tab's second segment. Env and the Supabase client are the
// boundaries; the screens, query hooks and the server's `accessible` decisions are shown as given.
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
const LIBRARY = [
  {
    study_id: ID(2),
    study_date: '2026-11-29',
    title: 'Walking in the Light',
    cover_path: '2026-11-29.jpg',
    bookmarked: true,
    journal_count: 1,
    post_count: 0,
    accessible: true,
  },
  {
    study_id: ID(1),
    study_date: '2026-11-19',
    title: 'Blessed is the man',
    cover_path: null,
    bookmarked: false,
    journal_count: 2,
    post_count: 0,
    accessible: true,
  },
];
const STUDY_ROW = {
  id: ID(1),
  study_date: '2026-11-19',
  title: 'Blessed is the man',
  cover_path: null,
  express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
  scripture_ref: 'Psalm 1',
  reader_mode: 'page',
};
const OFFLINE = { message: 'TypeError: Network request failed', code: '', details: '', hint: '' };

let fake: ReturnType<typeof createFakeSupabase>;
const libraryCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'my_library').length;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('UTC');
  jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-11-29T12:00:00Z'));
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.my_library = { data: LIBRARY, error: null };
  fake.rpcResults.get_study = { data: [STUDY_ROW], error: null };
  fake.rpcResults.record_study_view = {
    data: [{ completed: false, current_streak: 0 }],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openMyStudies() {
  await renderRouter(APP_ROUTES, { initialUrl: '/journal' });
  const journal = await screen.findByTestId('journal-screen');
  await fireEvent.press(within(journal).getByRole('tab', { name: 'My Studies' }));
  return journal;
}

describe('My Studies', () => {
  it('is the Journal tab’s second segment; Entries is selected first', async () => {
    await renderRouter(APP_ROUTES, { initialUrl: '/journal' });
    const journal = await screen.findByTestId('journal-screen');
    const tabs = within(journal);
    expect(tabs.getByRole('tab', { name: 'Entries' })).toBeSelected();
    expect(tabs.getByRole('tab', { name: 'My Studies' })).not.toBeSelected();
    await fireEvent.press(tabs.getByRole('tab', { name: 'My Studies' }));
    expect(tabs.getByRole('tab', { name: 'My Studies' })).toBeSelected();
    expect(await tabs.findByTestId('library-list')).toBeOnTheScreen();
    expect(tabs.queryByRole('button', { name: 'New entry' })).toBeNull();
  });

  it('lists every interacted study, newest first, with why it’s kept', async () => {
    const journal = await openMyStudies();
    const list = within(journal);
    const first = await list.findByTestId('library-study-0');
    expect(first).toHaveAccessibleName(
      'Walking in the Light, Sunday 29 November. Bookmarked, 1 journal entry',
    );
    expect(list.getByTestId('library-study-1')).toHaveAccessibleName(
      'Blessed is the man, Thursday 19 November. 2 journal entries',
    );
    // Shown as one chip per reason (redesign, 2026-12-03).
    expect(within(first).getByText('Bookmarked')).toBeOnTheScreen();
    expect(within(first).getByText('1 journal entry')).toBeOnTheScreen();
    expect(
      within(list.getByTestId('library-study-1')).getByText('2 journal entries'),
    ).toBeOnTheScreen();
    expect(list.queryByTestId('library-study-0-locked')).toBeNull();
  });

  it('opens a study in the reader', async () => {
    const journal = await openMyStudies();
    await fireEvent.press(await within(journal).findByTestId('library-study-1'));
    expect(await screen.findByTestId('study-reader-screen')).toBeOnTheScreen();
    expect(screen).toHavePathname(`/study/${ID(1)}`);
    expect(fake.rpc).toHaveBeenCalledWith('get_study', { p_study_id: ID(1) });
  });

  it('shows a lock, and doesn’t open, when the server says a study isn’t accessible', async () => {
    fake.rpcResults.my_library = {
      data: [LIBRARY[0], { ...LIBRARY[1], accessible: false }],
      error: null,
    };
    const journal = await openMyStudies();
    const list = within(journal);
    const locked = await list.findByTestId('library-study-1');
    expect(locked).toBeDisabled();
    expect(locked).toHaveAccessibleName(
      'Blessed is the man, Thursday 19 November. 2 journal entries. Locked',
    );
    expect(list.getByTestId('library-study-1-locked')).toBeOnTheScreen();
    expect(list.getByTestId('library-study-0')).toBeEnabled();
    await fireEvent.press(locked);
    expect(fake.rpc).not.toHaveBeenCalledWith('get_study', expect.anything());
  });

  it('invites a first bookmark when there’s nothing yet', async () => {
    fake.rpcResults.my_library = { data: [], error: null };
    const journal = await openMyStudies();
    expect(await within(journal).findByTestId('library-empty')).toBeOnTheScreen();
    expect(within(journal).getByText('Keep a study to come back to')).toBeOnTheScreen();
  });

  it('says when it’s offline, and tries again', async () => {
    fake.rpcResults.my_library = { data: null, error: OFFLINE };
    const journal = await openMyStudies();
    expect(
      await within(journal).findByText(
        'You’re offline. Connect to the internet to see your studies.',
      ),
    ).toBeOnTheScreen();
    fake.rpcResults.my_library = { data: LIBRARY, error: null };
    await fireEvent.press(within(journal).getByRole('button', { name: 'Try again' }));
    expect(await within(journal).findByTestId('library-study-0')).toBeOnTheScreen();
  });

  it('says when the server failed', async () => {
    fake.rpcResults.my_library = { data: null, error: { message: 'boom', code: 'XX000' } };
    const journal = await openMyStudies();
    // One retry for a server failure (shouldRetryLibrary) before the error shows.
    expect(
      await within(journal).findByText('We couldn’t load your studies.', {}, { timeout: 5000 }),
    ).toBeOnTheScreen();
  });

  it('keeps the loaded studies when a refresh fails offline', async () => {
    const journal = await openMyStudies();
    const list = within(journal);
    await list.findByTestId('library-study-0');
    fake.rpcResults.my_library = { data: null, error: OFFLINE };
    const { refreshControl } = list.getByTestId('library-list').props;
    await act(async () => refreshControl.props.onRefresh());
    expect(
      await list.findByText('You’re offline. Showing the studies loaded earlier.'),
    ).toBeOnTheScreen();
    expect(list.getByTestId('library-study-0')).toBeOnTheScreen();
  });

  it('asks My Studies again after a journal entry is saved (a linked entry adds a study)', async () => {
    fake.rpcResults.create_journal_entry = { data: ID(9), error: null };
    const journal = await openMyStudies();
    await within(journal).findByTestId('library-study-0');
    const before = libraryCalls();
    await act(async () => router.push({ pathname: '/journal/[id]', params: { id: 'new' } }));
    await screen.findByTestId('journal-editor-screen');
    await fireEvent.changeText(screen.getByTestId('journal-body'), 'A thought');
    await fireEvent.press(screen.getByTestId('journal-save'));
    await waitFor(() => expect(libraryCalls()).toBeGreaterThan(before));
  });
});
