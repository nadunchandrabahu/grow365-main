import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Linking } from 'react-native';
import { QueryClient } from '@tanstack/react-query';

import { groupsKeys } from '@/features/groups/api/groups';
import { practiceKey, usePracticeReadsStore } from '@/features/practice/lib/practiceReads';
import { READER_WEBVIEW_PROPS } from '@/features/reader/lib/webviewProps';
import { streakKeys } from '@/features/streak/api/streak';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { answerDialog, expectDialog, noDialog } from '@/test/confirmDialog';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 2.5. Env, the Supabase client and the WebView (stand-in in jest.setup.js) are the
// boundaries; the screen, query hook, status logic, navigation allowlist and timer are real.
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

const STUDY_ID = '00000000-0000-4000-8000-000000000002';
const STUDY_URL = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';
const ROW = {
  id: STUDY_ID,
  study_date: '2026-11-29',
  title: 'Walking in the Light',
  cover_path: '2026-11-29.jpg',
  express_url: STUDY_URL,
  scripture_ref: '1 John 1:5-10',
  reader_mode: 'page',
};

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.get_study = { data: [ROW], error: null };
  fake.rpcResults.record_study_view = {
    data: [{ completed: false, current_streak: 0 }],
    error: null,
  };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openReader() {
  await renderRouter(APP_ROUTES, { initialUrl: `/study/${STUDY_ID}` });
  return await screen.findByTestId('study-reader-webview');
}

/** The page posts a message, as the injected script does, from the URL it is showing. */
async function pageSays(data: string, url = STUDY_URL) {
  const webView = screen.getByTestId('study-reader-webview');
  await act(async () => webView.props.onMessage({ nativeEvent: { data, url } }));
}

describe('StudyReaderScreen', () => {
  it('asks the server for the study and loads its page with the safety settings', async () => {
    const webView = await openReader();
    expect(fake.rpc).toHaveBeenCalledWith('get_study', { p_study_id: STUDY_ID });
    expect(webView.props.source).toEqual({ uri: STUDY_URL });
    expect(webView.props).toMatchObject(READER_WEBVIEW_PROPS);
    expect(webView.props.injectedJavaScript).toContain('"type":"content"');
  });

  it('opens static mode when the server says so', async () => {
    fake.rpcResults.get_study = { data: [{ ...ROW, reader_mode: 'static' }], error: null };
    const webView = await openReader();
    expect(webView.props.source).toEqual({ uri: `${STUDY_URL}?page-mode=static` });
  });

  it('shows the cover until the page paints, then reveals the page', async () => {
    await openReader();
    expect(screen.getByLabelText('Opening the study')).toBeOnTheScreen();
    expect(screen.getByTestId('study-reader-cover').props.source).toEqual([
      expect.objectContaining({
        uri: 'https://storage.test/object/public/study-covers/2026-11-29.jpg',
      }),
    ]);
    await pageSays('{"type":"content"}');
    expect(screen.queryByLabelText('Opening the study')).not.toBeOnTheScreen();
  });

  it('ignores messages from anything but the study page (an error page, another site)', async () => {
    await openReader();
    await pageSays('{"type":"content"}', 'about:blank');
    await pageSays('{"type":"content"}', 'https://evil.example/webpage/elcHmRtsp0EJh');
    await pageSays('{"type":"navigate"}');
    expect(screen.getByLabelText('Opening the study')).toBeOnTheScreen();
  });

  it('reveals the page when loading ends, if the script never reported', async () => {
    const webView = await openReader();
    await act(async () => webView.props.onLoadEnd());
    expect(screen.queryByLabelText('Opening the study')).not.toBeOnTheScreen();
  });

  it('shows its own offline state instead of the platform’s page, and retries', async () => {
    const webView = await openReader();
    expect(webView.props.renderError()).toBeTruthy();
    await act(async () =>
      webView.props.onError({ nativeEvent: { description: 'net::ERR_INTERNET_DISCONNECTED' } }),
    );
    expect(screen.getByText('You’re offline')).toBeOnTheScreen();
    expect(screen.queryByTestId('study-reader-webview')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('study-reader-webview')).toBeOnTheScreen();
    expect(screen.getByLabelText('Opening the study')).toBeOnTheScreen();
  });

  it('shows a plain failure for other load errors', async () => {
    const webView = await openReader();
    await act(async () => webView.props.onHttpError({ nativeEvent: { statusCode: 500 } }));
    expect(screen.getByText('The study didn’t load')).toBeOnTheScreen();
  });

  it('keeps other links out of the reader: they open outside the app or are blocked', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const webView = await openReader();
    const decide = webView.props.onShouldStartLoadWithRequest as (r: { url: string }) => boolean;
    expect(decide({ url: `${STUDY_URL}#part-2` })).toBe(true);
    expect(decide({ url: 'https://www.instagram.com/grow365' })).toBe(false);
    expect(openURL).toHaveBeenCalledWith('https://www.instagram.com/grow365');
    expect(decide({ url: 'intent://scan/#Intent;scheme=zxing;end' })).toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('reports reading time once the page shows (R3)', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
    await openReader();
    await act(async () => jest.advanceTimersByTime(20_000)); // still loading: not counted
    expect(fake.rpc).not.toHaveBeenCalledWith('record_study_view', expect.anything());
    await pageSays('{"type":"content"}');
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('record_study_view', {
        p_study_id: STUDY_ID,
        p_seconds: 15,
      }),
    );
  });

  it('makes the daily-reminder offer due once a study is finished (task 5.3, R9)', async () => {
    await AsyncStorage.clear();
    fake.rpcResults.record_study_view = {
      data: [{ completed: true, current_streak: 1 }],
      error: null,
    };
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
    await openReader();
    await pageSays('{"type":"content"}');
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(async () =>
      expect(await AsyncStorage.getItem(`grow365-reminder-offer-${fakeSession().user.id}`)).toBe(
        'due',
      ),
    );
  });

  it('refreshes the streak and the groups’ “read today” once a study is finished (R4, R5)', async () => {
    const invalidate = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
    fake.rpcResults.record_study_view = {
      data: [{ completed: true, current_streak: 1 }],
      error: null,
    };
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
    await openReader();
    await pageSays('{"type":"content"}');
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: groupsKeys.allToday() }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: streakKeys.all });
  });

  it('doesn’t refresh the streak or groups for reading that hasn’t finished a study', async () => {
    const invalidate = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
    await openReader();
    await pageSays('{"type":"content"}');
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('record_study_view', expect.anything()),
    );
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: groupsKeys.allToday() });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: streakKeys.all });
  });

  it('doesn’t offer the reminder for reading that hasn’t finished a study', async () => {
    await AsyncStorage.clear();
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
    await openReader();
    await pageSays('{"type":"content"}');
    await act(async () => jest.advanceTimersByTime(15_000));
    await waitFor(() =>
      expect(fake.rpc).toHaveBeenCalledWith('record_study_view', expect.anything()),
    );
    expect(
      await AsyncStorage.getItem(`grow365-reminder-offer-${fakeSession().user.id}`),
    ).toBeNull();
  });

  it('has a Journal button that starts an entry linked to this study (task 3.2)', async () => {
    await openReader();
    const button = await screen.findByRole('button', {
      name: 'Write a journal entry about this study',
    });
    await fireEvent.press(button);
    expect(await screen.findByTestId('journal-editor-screen')).toBeOnTheScreen();
    expect(screen).toHavePathnameWithParams(`/journal/new?studyId=${STUDY_ID}`);
  });

  it('offers no Journal button for a study that didn’t open', async () => {
    fake.rpcResults.get_study = {
      data: null,
      error: { code: 'P0001', message: 'STUDY_NOT_ACCESSIBLE' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/study/${STUDY_ID}` });
    expect(await screen.findByText(/This study isn’t available/)).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Write a journal entry about this study' }),
    ).toBeNull();
  });

  it('explains a study the person can’t open, with a way back', async () => {
    fake.rpcResults.get_study = {
      data: null,
      error: { message: 'STUDY_NOT_ACCESSIBLE', code: 'P0001', details: '', hint: '' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/study/${STUDY_ID}` });
    expect(
      await screen.findByText(
        'This study isn’t available. You can open yesterday’s, today’s and tomorrow’s studies, and the ones in My Studies.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to Home' })).toBeOnTheScreen();
    expect(screen.queryByTestId('study-reader-webview')).not.toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledTimes(1); // no retry for a study that won't open
  });

  it('says when it can’t reach the server, and tries again', async () => {
    fake.rpcResults.get_study = {
      data: null,
      error: { message: 'TypeError: Network request failed', code: '', details: '', hint: '' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/study/${STUDY_ID}` });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to open this study.'),
    ).toBeOnTheScreen();
    fake.rpcResults.get_study = { data: [ROW], error: null };
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('study-reader-webview')).toBeOnTheScreen();
  });
});

// Task 3.3: the bookmark toggle. Its state is My Studies (my_library); the rules are the server's.
describe('StudyReaderScreen bookmark', () => {
  const LIBRARY_ROW = {
    study_id: STUDY_ID,
    study_date: '2026-11-29',
    title: 'Walking in the Light',
    cover_path: '2026-11-29.jpg',
    bookmarked: true,
    journal_count: 0,
    post_count: 0,
    accessible: true,
  };
  const HOME_TODAY = {
    id: STUDY_ID,
    study_date: '2026-11-29',
    relative_day: 0,
    title: 'Walking in the Light',
    cover_path: null,
    express_url: STUDY_URL,
    scripture_ref: null,
  };
  const libraryCalls = () => fake.rpc.mock.calls.filter(([name]) => name === 'my_library').length;

  it('bookmarks the study, and My Studies is asked again', async () => {
    await openReader();
    const button = await screen.findByRole('button', { name: 'Save this study' });
    expect(button).not.toBeSelected();
    const before = libraryCalls();
    // What the server lists once the bookmark exists.
    fake.rpcResults.my_library = { data: [LIBRARY_ROW], error: null };
    await fireEvent.press(button);
    expect(fake.rpc).toHaveBeenCalledWith('add_bookmark', { p_study_id: STUDY_ID });
    expect(await screen.findByRole('button', { name: 'Remove from Saved' })).toBeSelected();
    await waitFor(() => expect(libraryCalls()).toBeGreaterThan(before));
  });

  it('shows a bookmarked study as bookmarked, and removes it straight away while it’s on Home', async () => {
    fake.rpcResults.my_library = { data: [LIBRARY_ROW], error: null };
    fake.rpcResults.home_studies = { data: [HOME_TODAY], error: null };
    await openReader();
    const button = await screen.findByRole('button', { name: 'Remove from Saved' });
    await waitFor(() =>
      expect(fake.rpc.mock.calls.some(([name]) => name === 'home_studies')).toBe(true),
    );
    fake.rpcResults.my_library = { data: [], error: null };
    await fireEvent.press(button);
    expect(noDialog()).toBe(true);
    expect(fake.deletes).toHaveBeenCalledWith('bookmarks', 'study_id', STUDY_ID);
    expect(await screen.findByRole('button', { name: 'Save this study' })).toBeOnTheScreen();
  });

  it('asks first when removing the bookmark would close an older study for good', async () => {
    fake.rpcResults.my_library = { data: [LIBRARY_ROW], error: null };
    fake.rpcResults.home_studies = { data: [], error: null }; // 29 Nov is no longer on Home
    jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-12-09T12:00:00Z'));
    await openReader();
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove from Saved' }));
    const dialog = await expectDialog('Remove from Saved?', /won’t open again/);
    expect(fake.deletes).not.toHaveBeenCalled();
    expect(dialog.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Remove',
      'Keep',
    ]);
    await answerDialog('Remove');
    expect(fake.deletes).toHaveBeenCalledWith('bookmarks', 'study_id', STUDY_ID);
  });

  it('doesn’t ask when a journal entry keeps the older study in My Studies', async () => {
    fake.rpcResults.my_library = { data: [{ ...LIBRARY_ROW, journal_count: 2 }], error: null };
    fake.rpcResults.home_studies = { data: [], error: null };
    jest.spyOn(dates, 'now').mockReturnValue(new Date('2026-12-09T12:00:00Z'));
    await openReader();
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove from Saved' }));
    expect(noDialog()).toBe(true);
    expect(fake.deletes).toHaveBeenCalledWith('bookmarks', 'study_id', STUDY_ID);
  });

  it('goes back and explains when the server refuses', async () => {
    fake.rpcResults.add_bookmark = {
      data: null,
      error: { message: 'TypeError: Network request failed', code: '', details: '', hint: '' },
    };
    await openReader();
    const button = await screen.findByRole('button', { name: 'Save this study' });
    // Offline: the refetch afterwards fails too, so only the rollback can undo the change.
    fake.rpcResults.my_library = {
      data: null,
      error: { message: 'TypeError: Network request failed', code: '', details: '', hint: '' },
    };
    await fireEvent.press(button);
    await expectDialog(
      'Study not saved',
      'You’re offline. Connect to the internet to change what’s saved.',
    );
    await answerDialog('OK');
    await waitFor(() =>
      expect(fake.rpc.mock.calls.filter(([n]) => n === 'my_library').length).toBe(2),
    );
    // Let the header catch up with the cache before checking it stayed unbookmarked
    // (a real-time wait; a sleep inside act hangs here).
    const start = Date.now();
    await waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(300));
    expect(screen.getByRole('button', { name: 'Save this study' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Remove from Saved' })).toBeNull();
  });

  it('offers no bookmark for a study that didn’t open', async () => {
    fake.rpcResults.get_study = {
      data: null,
      error: { code: 'P0001', message: 'STUDY_NOT_ACCESSIBLE' },
    };
    await renderRouter(APP_ROUTES, { initialUrl: `/study/${STUDY_ID}` });
    expect(await screen.findByText(/This study isn’t available/)).toBeOnTheScreen();
    expect(screen.queryByTestId('reader-bookmark')).toBeNull();
  });
});

// Full-screen reading (2026-12-04, the human's request): a tap on the page slides the header and
// reading bar away and the next brings them back; after 5 s with nothing pressed they go by
// themselves. The page's tap arrives as the injected script's message.
describe('StudyReaderScreen full-screen reading', () => {
  /** Whether the header and the bar are slid away (out of reach and of the screen reader). */
  function barsHidden(): [boolean, boolean] {
    const opts = { includeHiddenElements: true };
    const header = screen.getByTestId('reader-header', opts);
    const dock = screen.getByTestId('reader-bar-dock', opts);
    for (const bar of [header, dock]) {
      // Hidden and unreachable go together.
      expect(bar.props.pointerEvents === 'none').toBe(bar.props.accessibilityElementsHidden);
    }
    return [header.props.accessibilityElementsHidden, dock.props.accessibilityElementsHidden];
  }
  const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

  beforeEach(async () => {
    await AsyncStorage.clear();
    // No screen reader unless a test says so (set each time: the stand-in is a shared mock).
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
  });

  it('injects the tap listener with the content script', async () => {
    const webView = await openReader();
    expect(webView.props.injectedJavaScript).toContain('"type":"tap"');
    expect(webView.props.injectedJavaScriptBeforeContentLoaded).toContain('"type":"tap"');
  });

  it('goes full screen 5 s after the page shows, and not while it’s still opening', async () => {
    await openReader();
    await screen.findByTestId('reader-bar');
    await advance(10_000); // still opening: the bars stay
    expect(barsHidden()).toEqual([false, false]);
    await pageSays('{"type":"content"}');
    await advance(4_900);
    expect(barsHidden()).toEqual([false, false]);
    await advance(200);
    expect(barsHidden()).toEqual([true, true]);
  });

  it('takes taps from Android, which names the page by its origin alone', async () => {
    await openReader();
    await pageSays('{"type":"content"}', 'https://new.express.adobe.com');
    expect(screen.queryByLabelText('Opening the study')).not.toBeOnTheScreen();
    await pageSays('{"type":"tap"}', 'https://new.express.adobe.com');
    expect(barsHidden()).toEqual([true, true]);
    await pageSays('{"type":"tap"}', 'https://new.express.adobe.com');
    expect(barsHidden()).toEqual([false, false]);
  });

  it('a tap on the page hides the bars, and the next brings them back', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"tap"}');
    expect(barsHidden()).toEqual([true, true]);
    await pageSays('{"type":"tap"}');
    expect(barsHidden()).toEqual([false, false]);
    expect(screen.getByRole('button', { name: 'Save this study' })).toBeOnTheScreen();
    // Back again, they go by themselves after another 5 s.
    await advance(5_100);
    expect(barsHidden()).toEqual([true, true]);
  });

  it('ignores taps while the page is still opening, and taps from another page', async () => {
    await openReader();
    await pageSays('{"type":"tap"}');
    expect(barsHidden()).toEqual([false, false]);
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"tap"}', 'https://evil.example/');
    expect(barsHidden()).toEqual([false, false]);
  });

  it('keeps the bars while a finger is on them, counting 5 s again from the touch', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await advance(4_000);
    await fireEvent(screen.getByTestId('reader-bar-dock'), 'touchStart');
    await advance(4_000);
    expect(barsHidden()).toEqual([false, false]);
    await advance(1_100);
    expect(barsHidden()).toEqual([true, true]);
  });

  it('keeps the bar after a bookmark change, so the person sees it changed', async () => {
    fake.rpcResults.my_library = { data: [], error: null };
    await openReader();
    await pageSays('{"type":"content"}');
    const bookmark = await screen.findByRole('button', { name: 'Save this study' });
    await advance(4_000);
    // What the server lists once the bookmark exists.
    fake.rpcResults.my_library = {
      data: [
        {
          study_id: STUDY_ID,
          study_date: '2026-11-29',
          title: 'Walking in the Light',
          cover_path: '2026-11-29.jpg',
          bookmarked: true,
          journal_count: 0,
          post_count: 0,
          accessible: true,
        },
      ],
      error: null,
    };
    await fireEvent.press(bookmark);
    expect(fake.rpc).toHaveBeenCalledWith('add_bookmark', { p_study_id: STUDY_ID });
    expect(await screen.findByRole('button', { name: 'Remove from Saved' })).toBeOnTheScreen();
    // Saving restarted the 5 s: still there 4 s on.
    await advance(4_000);
    expect(barsHidden()).toEqual([false, false]);
  });

  it('never hides the bars with a screen reader on (controls that vanish can’t be reached)', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await openReader();
    await pageSays('{"type":"content"}');
    await advance(10_000);
    await pageSays('{"type":"tap"}');
    expect(barsHidden()).toEqual([false, false]);
  });

  it('says how to bring the bars back the first two times they go', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"tap"}');
    expect(await screen.findByText('Tap the page to show the buttons')).toBeOnTheScreen();
    await advance(3_100);
    expect(screen.queryByText('Tap the page to show the buttons')).toBeNull();
    expect(await AsyncStorage.getItem('grow365-reader-fullscreen-hint')).toBe('1');
  });

  it('doesn’t say it a third time', async () => {
    await AsyncStorage.setItem('grow365-reader-fullscreen-hint', '2');
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"tap"}');
    await advance(500);
    expect(screen.queryByText('Tap the page to show the buttons')).toBeNull();
    expect(await AsyncStorage.getItem('grow365-reader-fullscreen-hint')).toBe('2');
  });

  it('has its own Back, which leaves the reader (to Home when it was opened from a link)', async () => {
    await openReader();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
  });
});

// Task 6.1f: "I did it", the bar's third tile. 6.1h: it wakes once the page has said the study's
// Practice section was on screen for 20 seconds in all (SECTION_SCRIPT's `section` message), and
// shows "Done today" once today's is done (one a day).
describe('StudyReaderScreen "I did it"', () => {
  // The bars slide away after 5 s of full-screen reading; the tile is still there.
  const didIt = () => screen.getByRole('button', { name: 'Did it', includeHiddenElements: true });
  const ASLEEP = 'Unlocks after 20 seconds in the Practice section';
  const AWAKE = 'Tell your groups how you put this study into practice';
  const DONE = 'You did it for this study today. You can share your next one tomorrow.';
  const USED =
    'You’ve said you did it today for another study. You can share your next one tomorrow.';
  const state = () => didIt().props.accessibilityHint as string;
  const mark = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
  const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

  beforeEach(async () => {
    await AsyncStorage.clear();
    usePracticeReadsStore.setState({ userId: null, loaded: false, reads: {} });
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    jest.mocked(Haptics.impactAsync).mockClear();
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z'), advanceTimers: true });
    jest.spyOn(dates, 'now').mockImplementation(() => new Date(Date.now()));
  });

  it('shows the three tiles in order: Journal, Save, I did it', async () => {
    await openReader();
    await screen.findByRole('button', { name: 'Save this study' });
    const bar = screen.getByTestId('reader-bar');
    const words = ['Journal', 'Save', 'Did it'].map((word) => screen.getByText(word));
    for (const word of words) expect(bar).toContainElement(word);
    expect(
      screen
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel)
        .slice(-3),
    ).toEqual(['Write a journal entry about this study', 'Save this study', 'Did it']);
  });

  it('sleeps until Practice is reached, and a tap says how to wake it', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    expect(state()).toBe(ASLEEP);
    expect(mark('reader-did-it-asleep')).toBeOnTheScreen();
    // 6.1n: a padlock while it's locked.
    expect(
      within(
        screen.getByTestId('reader-did-it-asleep', { includeHiddenElements: true }),
      ).getByTestId('practice-mark-lock', {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    await fireEvent.press(didIt());
    expect(await screen.findByText('Scroll down to Practice to say you did it')).toBeOnTheScreen();
    expect(screen).toHavePathname(`/study/${STUDY_ID}`);
    await advance(3_100);
    expect(screen.queryByText('Scroll down to Practice to say you did it')).toBeNull();
  });

  it('counts 20 seconds in Practice, then wakes with one light haptic and stays awake', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}');
    expect(mark('reader-did-it-counting')).toBeOnTheScreen();
    await advance(19_000);
    expect(state()).toBe(ASLEEP);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    await pageSays('{"type":"tap"}'); // the bars had slid away for full-screen reading
    await fireEvent.press(didIt());
    expect(
      await screen.findByText('Stay with Practice a little longer to say you did it'),
    ).toBeOnTheScreen();
    await advance(1_100);
    expect(state()).toBe(AWAKE);
    expect(mark('reader-did-it-awake')).toBeOnTheScreen();
    // 6.1n: the padlock has burst into the bolt, with its sparks.
    const awakeMark = within(
      screen.getByTestId('reader-did-it-awake', { includeHiddenElements: true }),
    );
    expect(
      awakeMark.queryByTestId('practice-mark-lock', { includeHiddenElements: true }),
    ).toBeNull();
    expect(
      awakeMark.getByTestId('practice-mark-sparks', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    // Leaving Practice doesn't put it back to sleep: the study has had its 20 seconds.
    await pageSays('{"type":"section","practice":false}');
    expect(state()).toBe(AWAKE);
  });

  it('adds up the time across scrolls, and doesn’t count while Practice is away', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}');
    await advance(12_000);
    await pageSays('{"type":"section","practice":false}');
    await advance(30_000);
    expect(state()).toBe(ASLEEP);
    await pageSays('{"type":"section","practice":true}');
    await advance(8_100);
    expect(state()).toBe(AWAKE);
  });

  it('remembers a study that has had its 20 seconds: awake from the start, no haptic', async () => {
    await AsyncStorage.setItem(
      `grow365-practice-reads-${fakeSession().user.id}`,
      JSON.stringify({ [practiceKey(STUDY_ID, '2026-11-29')]: 20_000 }),
    );
    await openReader();
    await pageSays('{"type":"content"}');
    await waitFor(() => expect(state()).toBe(AWAKE));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it('starts again when the study comes round a year later (R1a; 2026-12-16)', async () => {
    // Its 20 seconds last year (for 29 November 2025), and time saved under the id alone.
    await AsyncStorage.setItem(
      `grow365-practice-reads-${fakeSession().user.id}`,
      JSON.stringify({ [practiceKey(STUDY_ID, '2025-11-29')]: 20_000, [STUDY_ID]: 20_000 }),
    );
    await openReader();
    await pageSays('{"type":"content"}');
    await advance(1_000);
    expect(state()).toBe(ASLEEP);
    // This year's time is counted for this year's day.
    await pageSays('{"type":"section","practice":true}');
    await advance(20_100);
    expect(state()).toBe(AWAKE);
    expect(usePracticeReadsStore.getState().reads[practiceKey(STUDY_ID, '2026-11-29')]).toBe(
      20_000,
    );
  });

  it('brings the bars back when it wakes in full-screen reading', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"tap"}');
    const dock = () => screen.getByTestId('reader-bar-dock', { includeHiddenElements: true });
    expect(dock().props.accessibilityElementsHidden).toBe(true);
    await pageSays('{"type":"section","practice":true}');
    expect(dock().props.accessibilityElementsHidden).toBe(true);
    await advance(20_100);
    expect(dock().props.accessibilityElementsHidden).toBe(false);
  });

  it('opens the "I did it" sheet when awake', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}');
    await advance(20_100);
    await fireEvent.press(didIt());
    await waitFor(() => expect(screen).toHavePathname(`/study/did-it/${STUDY_ID}`));
  });

  it('shows "Done today" with a tick when today’s was for this study, and can’t be used', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 4, done_today: true, today_study_id: STUDY_ID }],
      error: null,
    };
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}');
    await advance(20_100);
    // Named as it reads, so what a screen reader says matches what's shown.
    const done = () =>
      screen.getByRole('button', { name: 'Done today', includeHiddenElements: true });
    await waitFor(() => expect(done()).toHaveProp('accessibilityHint', DONE));
    expect(done()).toBeDisabled();
    expect(screen.getByText('Done today')).toBeOnTheScreen();
    expect(mark('reader-did-it-done')).toBeOnTheScreen();
    expect(mark('reader-did-it-tick')).toBeTruthy();
    await fireEvent.press(done());
    expect(screen).toHavePathname(`/study/${STUDY_ID}`);
  });

  it('greys out "I did it" when today’s was for another study (6.1k)', async () => {
    fake.rpcResults.practice_status = {
      data: [
        {
          practice_count: 4,
          done_today: true,
          today_study_id: '00000000-0000-4000-8000-0000000000ff',
        },
      ],
      error: null,
    };
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}');
    await advance(20_100);
    await waitFor(() => expect(state()).toBe(USED));
    // Greyed out, but a tap says why (the human's request, 2026-12-15).
    expect(didIt()).not.toBeDisabled();
    expect(screen.queryByText('Done today')).toBeNull();
    expect(screen.getByText('Did it')).toBeOnTheScreen();
    expect(mark('reader-did-it-used')).toBeOnTheScreen();
    expect(mark('reader-did-it-tick')).toBeNull();
    await fireEvent.press(didIt());
    expect(screen).toHavePathname(`/study/${STUDY_ID}`);
    expect(await screen.findByTestId('reader-did-it-practiced')).toHaveTextContent(
      'You’ve already practiced today. Come back tomorrow.',
    );
    expect(screen.queryByTestId('reader-did-it-locked')).toBeNull();
  });

  it('ignores Practice news from another page', async () => {
    await openReader();
    await pageSays('{"type":"content"}');
    await pageSays('{"type":"section","practice":true}', 'https://evil.example/');
    await advance(21_000);
    expect(state()).toBe(ASLEEP);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});
