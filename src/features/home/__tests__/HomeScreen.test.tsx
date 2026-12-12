import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { Dimensions, StyleSheet } from 'react-native';

import { minCardHeight } from '@/features/home/components/StudyCard';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// Task 2.4. Env, the Supabase client and the clock are the boundaries; the screen, query hook,
// page mapping, pager (stand-in in jest.setup.js) and route guards are real.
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

const TODAY_SUMMARY =
  'Jesus is the light of the world. Today we ask what it means to walk in that light, day by day.';

// Sunday 29 Nov 2026, 07:30 in Sydney.
const NOW = new Date('2026-11-28T20:30:00Z');

function row(
  relativeDay: -1 | 0 | 1,
  date: string,
  title: string,
  coverPath: string | null = `${date}.jpg`,
) {
  return {
    id: `00000000-0000-4000-8000-00000000000${relativeDay + 2}`,
    study_date: date,
    relative_day: relativeDay,
    title,
    cover_path: coverPath,
    express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
    scripture_ref: 'Psalm 1',
    summary: relativeDay === 0 ? TODAY_SUMMARY : null,
  };
}
const THREE = [
  row(-1, '2026-11-28', 'Rooted in Love'),
  row(0, '2026-11-29', 'Walking in the Light'),
  row(1, '2026-11-30', 'The Good Shepherd', null),
];

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'now').mockReturnValue(NOW);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('Australia/Sydney');
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = { data: THREE, error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => jest.restoreAllMocks());

/** React Native's Jest ScrollView keeps the RefreshControl as a prop; call the handler a pull runs. */
async function pullToRefresh() {
  const control = screen.getByTestId('home-scroll').props.refreshControl as {
    props: { onRefresh: () => void };
  };
  await act(async () => control.props.onRefresh());
}

async function openHome() {
  await renderRouter(APP_ROUTES, { initialUrl: '/' });
  return await screen.findByTestId('home-screen');
}

describe('home', () => {
  it('greets the person by name for the time of day', async () => {
    await openHome();
    expect(await screen.findByRole('header', { name: 'Good morning, Alice' })).toBeOnTheScreen();
  });

  it('shows three pages, Yesterday, Today and Tomorrow, with titles and dates', async () => {
    await openHome();
    expect(await screen.findByText('Walking in the Light')).toBeOnTheScreen();
    expect(screen.getByText('Rooted in Love')).toBeOnTheScreen();
    expect(screen.getByText('The Good Shepherd')).toBeOnTheScreen();
    expect(screen.getByText('Saturday 28 November')).toBeOnTheScreen();
    expect(screen.getByText('Sunday 29 November')).toBeOnTheScreen();
    expect(screen.getByText('Monday 30 November')).toBeOnTheScreen();
    expect(fake.rpc).toHaveBeenCalledWith('home_studies');
  });

  it('opens on Today', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    const pager = screen.getByTestId('home-pager');
    expect(pager.props.contentOffset).toEqual({ x: pager.props.snapToInterval, y: 0 });
    expect(screen.getByRole('button', { name: 'Today’s study, 2 of 3' })).toBeSelected();
  });

  it('labels the page dots and follows a swipe', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    const dots = ['Yesterday’s study, 1 of 3', 'Today’s study, 2 of 3', 'Tomorrow’s study, 3 of 3'];
    dots.forEach((name) => expect(screen.getByRole('button', { name })).toBeOnTheScreen());

    // A swipe settles on a card boundary: one card is one snap interval.
    const pager = screen.getByTestId('home-pager');
    const step = pager.props.snapToInterval as number;
    expect(step).toBeGreaterThan(0);
    await act(async () =>
      fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 2 * step } } }),
    );
    expect(screen.getByRole('button', { name: dots[2] })).toBeSelected();
    expect(screen.getByRole('button', { name: dots[1] })).not.toBeSelected();
  });

  it('shows the cards side by side, with the neighbours peeking in at the edges', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    const pager = screen.getByTestId('home-pager');
    const sidePadding = (pager.props.contentContainerStyle as { paddingHorizontal: number })
      .paddingHorizontal;
    // The space either side of the centre card (less the gap) is where a neighbour shows, and
    // all three cards are rendered from the start so the neighbours are there to peek.
    const gap = 12;
    expect(sidePadding - gap / 2).toBeGreaterThan(gap);
    ['home-card--1', 'home-card-0', 'home-card-1'].forEach((id) =>
      expect(screen.getByTestId(id)).toBeOnTheScreen(),
    );
    expect(pager.props.horizontal).toBe(true);
    expect(pager.props.disableIntervalMomentum).toBe(true);
  });

  it('keeps the cards tall enough for their text, so Home scrolls at large text sizes (6.3)', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    const row = screen.getByTestId('home-pager-row');
    const gap = 12;
    // The test renderer's window has its own font scale (2 in React Native's mock).
    const { fontScale } = Dimensions.get('window');
    expect(StyleSheet.flatten(row.props.style).minHeight).toBe(minCardHeight(fontScale) + gap);
  });

  it('works out a card’s least height from the text size, up to the card’s caps (6.3)', () => {
    // At the usual size: the chip or wordmark, a three-line title and the scripture over the
    // cover; then the date, three summary lines and Read more.
    expect(minCardHeight(1)).toBe(416);
    expect(minCardHeight(0.85)).toBe(minCardHeight(1));
    expect(minCardHeight(1.3)).toBeGreaterThan(minCardHeight(1));
    expect(minCardHeight(2)).toBeGreaterThan(minCardHeight(1.3));
    // The cover's text stops growing at 1.6 and the summary's at 1.4 (maxFontSizeMultiplier).
    expect(minCardHeight(2)).toBe(minCardHeight(1.6));
    expect(minCardHeight(3)).toBe(minCardHeight(1.6));
  });

  it('shows the summary under the cover, cut to a few lines', async () => {
    await openHome();
    const summary = await screen.findByTestId('home-summary-0');
    expect(summary).toHaveTextContent(TODAY_SUMMARY);
    expect(summary.props.numberOfLines).toBe(3);
    // Days without a summary show none.
    expect(screen.queryByTestId('home-summary-1')).toBeNull();
  });

  it('offers More only when the summary is cut, and More opens the whole summary', async () => {
    await openHome();
    await screen.findByTestId('home-summary-0');
    const measure = screen.getByTestId('home-summary-measure-0', { includeHiddenElements: true });

    await act(async () => fireEvent(measure, 'textLayout', { nativeEvent: { lines: [1, 2, 3] } }));
    expect(screen.queryByRole('button', { name: 'More about today’s study' })).toBeNull();

    await act(async () =>
      fireEvent(measure, 'textLayout', { nativeEvent: { lines: [1, 2, 3, 4, 5] } }),
    );
    const more = screen.getByRole('button', { name: 'More about today’s study' });
    // A pill that says Read more (redesign, 2026-12-04).
    expect(within(more).getByText('Read more')).toBeOnTheScreen();
    await fireEvent.press(more);
    expect(screen).toHavePathname('/study/about/00000000-0000-4000-8000-000000000002');
    const sheet = await screen.findByTestId('study-about-sheet');
    expect(within(sheet).getByRole('header', { name: 'Walking in the Light' })).toBeOnTheScreen();
    expect(within(sheet).getByText(TODAY_SUMMARY)).toBeOnTheScreen();
    expect(within(sheet).getByText('Today, Sunday 29 November')).toBeOnTheScreen();

    await fireEvent.press(
      within(sheet).getByRole('button', { name: 'Open study: Walking in the Light' }),
    );
    expect(screen).toHavePathname('/study/00000000-0000-4000-8000-000000000002');
  });

  it('says so when the summary sheet’s study is no longer on Home', async () => {
    await renderRouter(APP_ROUTES, {
      initialUrl: '/study/about/00000000-0000-4000-8000-0000000000ff',
    });
    expect(await screen.findByText('This study isn’t on Home any more.')).toBeOnTheScreen();
  });

  it('says when the summary sheet can’t load offline, and tries again (6.3)', async () => {
    fake.rpcResults.home_studies = {
      data: null,
      error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' },
    };
    await renderRouter(APP_ROUTES, {
      initialUrl: '/study/about/00000000-0000-4000-8000-000000000002',
    });
    expect(
      await screen.findByText('You’re offline. Connect to the internet to see this study.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('This study isn’t on Home any more.')).toBeNull();
    fake.rpcResults.home_studies = { data: THREE, error: null };
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('header', { name: 'Walking in the Light' })).toBeOnTheScreen();
  });

  it('says when the summary sheet can’t load for another reason (6.3)', async () => {
    fake.rpcResults.home_studies = { data: null, error: { message: 'boom', code: 'XX000' } };
    await renderRouter(APP_ROUTES, {
      initialUrl: '/study/about/00000000-0000-4000-8000-000000000002',
    });
    // Other failures get one retry first (shouldRetryHome), so allow for its delay.
    expect(
      await screen.findByText('We couldn’t load this study.', {}, { timeout: 4000 }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });

  it('keeps a long name on one line under the greeting', async () => {
    const long = 'Bartholomew Alexander Fitzwilliam-Montgomery the Third';
    Object.assign(fake.profileRow, { display_name: long });
    await openHome();
    expect(await screen.findByRole('header', { name: `Good morning, ${long}` })).toBeOnTheScreen();
    const name = screen.getByTestId('home-name');
    expect(name).toHaveTextContent(long);
    expect(name.props.numberOfLines).toBe(1);
    expect(name.props.ellipsizeMode).toBe('tail');
    expect(screen.getByText('Good morning')).toBeOnTheScreen();
  });

  it('moves to a page when its dot is tapped', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    await act(async () =>
      fireEvent.press(screen.getByRole('button', { name: 'Yesterday’s study, 1 of 3' })),
    );
    expect(screen.getByRole('button', { name: 'Yesterday’s study, 1 of 3' })).toBeSelected();
  });

  it('shows covers from Storage, and a calm placeholder when a study has none', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    // expo-image hands its source to the native view as a list.
    expect(screen.getByTestId('home-cover-0').props.source).toEqual([
      expect.objectContaining({
        uri: 'https://storage.test/object/public/study-covers/2026-11-29.jpg',
      }),
    ]);
    expect(screen.getByTestId('home-cover-placeholder-1')).toBeOnTheScreen();
  });

  it('opens the reader when a study is tapped', async () => {
    await openHome();
    await fireEvent.press(
      await screen.findByRole('button', {
        name: `Open today’s study: Walking in the Light, Psalm 1. ${TODAY_SUMMARY}`,
      }),
    );
    expect(screen).toHavePathname('/study/00000000-0000-4000-8000-000000000002');
  });

  it('says when a day has no study yet', async () => {
    fake.rpcResults.home_studies = { data: THREE.slice(0, 2), error: null };
    await openHome();
    expect(
      await screen.findByText('Tomorrow’s study isn’t ready yet. Check back later.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Monday 30 November')).toBeOnTheScreen();
  });

  it('shows a loading state while the studies load', async () => {
    let finish: (value: { data: unknown; error: null }) => void = () => {};
    fake.rpc.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)) as never);
    await openHome();
    expect(screen.getByLabelText('Loading today’s study')).toBeOnTheScreen();
    await act(async () => finish({ data: THREE, error: null }));
    expect(await screen.findByText('Walking in the Light')).toBeOnTheScreen();
  });

  it('explains an error and can try again', async () => {
    fake.rpcResults.home_studies = { data: null, error: { message: 'boom', code: 'XX000' } };
    await openHome();
    expect(
      await screen.findByText('We couldn’t load today’s study.', {}, { timeout: 4000 }),
    ).toBeOnTheScreen();

    fake.rpcResults.home_studies = { data: THREE, error: null };
    // Every tab is mounted (native tabs), so look inside Home: the Journal tab has its own retry.
    await fireEvent.press(
      within(screen.getByTestId('home-screen')).getByRole('button', { name: 'Try again' }),
    );
    expect(await screen.findByText('Walking in the Light')).toBeOnTheScreen();
  });

  it('says when the phone is offline and nothing is cached yet', async () => {
    fake.rpcResults.home_studies = {
      data: null,
      error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' },
    };
    await openHome();
    expect(
      await screen.findByText(
        'You’re offline. Connect to the internet to see today’s study.',
        {},
        { timeout: 4000 },
      ),
    ).toBeOnTheScreen();
  });

  it('keeps showing the studies it has when a refresh fails offline', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    fake.rpcResults.home_studies = {
      data: null,
      error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' },
    };
    await pullToRefresh();
    expect(
      await screen.findByText(
        'You’re offline. Showing the studies loaded earlier.',
        {},
        { timeout: 4000 },
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Walking in the Light')).toBeOnTheScreen();
  });

  it('refreshes when pulled down', async () => {
    await openHome();
    await screen.findByText('Walking in the Light');
    fake.rpcResults.home_studies = {
      data: [THREE[0], row(0, '2026-11-29', 'Walking in the Light (edited)'), THREE[2]],
      error: null,
    };
    await pullToRefresh();
    await waitFor(() =>
      expect(screen.getByText('Walking in the Light (edited)')).toBeOnTheScreen(),
    );
  });

  it('opens Profile from the header', async () => {
    await openHome();
    await fireEvent.press(await screen.findByRole('link', { name: 'Profile' }));
    expect(await screen.findByTestId('profile-screen')).toBeOnTheScreen();
  });
});
