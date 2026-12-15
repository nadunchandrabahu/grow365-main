import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { practiceKey, usePracticeReadsStore } from '@/features/practice/lib/practiceReads';
import * as dates from '@/lib/dates';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// 6.1h (R13): "I did it" on Home's cards. Each card with a study has the button, left of Read
// more; it wakes once that study's Practice section has had its 20 seconds on this phone, opens
// the same sheet as the reader, and says "Done today" on every card once today's is done.
// Env, the Supabase client and the clock are the boundaries; Home, the cards and the hooks are real.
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

// Sunday 29 Nov 2026, 07:30 in Sydney.
const NOW = new Date('2026-11-28T20:30:00Z');
const TODAY_ID = '00000000-0000-4000-8000-000000000002';

function row(relativeDay: -1 | 0 | 1, date: string, title: string) {
  return {
    id: `00000000-0000-4000-8000-00000000000${relativeDay + 2}`,
    study_date: date,
    relative_day: relativeDay,
    title,
    cover_path: null,
    express_url: 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh',
    scripture_ref: 'Psalm 1',
    summary: null,
  };
}
const THREE = [
  row(-1, '2026-11-28', 'Rooted in Love'),
  row(0, '2026-11-29', 'Walking in the Light'),
  row(1, '2026-11-30', 'The Good Shepherd'),
];
const CHRISTMAS = {
  id: '00000000-0000-4000-8000-000000000025',
  study_date: '2026-12-25',
  special_label: 'Christmas',
  title: 'The Word became flesh',
  cover_path: null,
  scripture_ref: 'John 1:14',
  summary: null,
  opens_on: '2026-11-27',
  closes_on: '2027-01-08',
  is_open: true,
};

const ASLEEP = 'Unlocks after 20 seconds in this study’s Practice section';
const PADLOCKS = () =>
  screen.queryAllByTestId('practice-mark-lock', { includeHiddenElements: true });
const AWAKE = 'Tell your groups how you put this study into practice';
const DONE = 'You did it for this study today. You can share your next one tomorrow.';
const USED =
  'You’ve said you did it today for another study. You can share your next one tomorrow.';

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(async () => {
  await AsyncStorage.clear();
  usePracticeReadsStore.setState({ userId: null, loaded: false, reads: {} });
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.spyOn(dates, 'now').mockReturnValue(NOW);
  jest.spyOn(dates, 'deviceTimeZone').mockReturnValue('Australia/Sydney');
  fake = createFakeSupabase(fakeSession('alice@test.local'));
  fake.rpcResults.home_studies = { data: THREE, error: null };
  jest.mocked(getSupabase).mockReturnValue(fake.client);
});

afterEach(() => jest.restoreAllMocks());

async function openHome() {
  await renderRouter(APP_ROUTES, { initialUrl: '/' });
  await screen.findByText('Walking in the Light');
}

const didIt = (name: string) => screen.getByRole('button', { name: `Did it: ${name}` });

/** Today's study on the day it's for (the key its 20 seconds are kept by). */
const TODAY_READ = practiceKey(TODAY_ID, '2026-11-29');

/** Marks studies (practiceKey: a study on a day) as having had their 20 seconds on this phone. */
async function readOnThisPhone(...keys: string[]) {
  await AsyncStorage.setItem(
    `grow365-practice-reads-${fakeSession().user.id}`,
    JSON.stringify(Object.fromEntries(keys.map((key) => [key, 20_000]))),
  );
}

describe('Home: "I did it" on the cards', () => {
  it('gives each day’s card the button, asleep until its Practice has had 20 seconds', async () => {
    await openHome();
    for (const name of ['yesterday’s study', 'today’s study', 'tomorrow’s study']) {
      expect(didIt(name)).toHaveProp('accessibilityHint', ASLEEP);
      expect(didIt(name)).not.toBeDisabled();
    }
    // 6.1n: a padlock on each, while locked.
    expect(PADLOCKS()).toHaveLength(3);
    await fireEvent.press(didIt('today’s study'));
    expect(
      await screen.findByText('Open the study and stay with Practice for 20 seconds first'),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
  });

  it('starts locked again when the study comes round a year later (R1a; 2026-12-16)', async () => {
    // Read last year (the same study for 29 November 2025), and time saved under the id alone.
    await readOnThisPhone(practiceKey(TODAY_ID, '2025-11-29'), TODAY_ID);
    await openHome();
    await waitFor(() => expect(PADLOCKS()).toHaveLength(3));
    expect(didIt('today’s study')).toHaveProp('accessibilityHint', ASLEEP);
  });

  it('opens the "I did it" sheet for a study read on this phone', async () => {
    await readOnThisPhone(TODAY_READ);
    await openHome();
    await waitFor(() => expect(didIt('today’s study')).toHaveProp('accessibilityHint', AWAKE));
    expect(didIt('yesterday’s study')).toHaveProp('accessibilityHint', ASLEEP);
    // Read before Home opened: today's shows the bolt at once (no padlock, no burst).
    expect(PADLOCKS()).toHaveLength(2);
    await fireEvent.press(didIt('today’s study'));
    await waitFor(() => expect(screen).toHavePathname(`/study/did-it/${TODAY_ID}`));
  });

  it('says "Done today" with a tick only on the study it was for; the others grey out (6.1k)', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 2, done_today: true, today_study_id: TODAY_ID }],
      error: null,
    };
    await readOnThisPhone(TODAY_READ);
    await openHome();
    const done = await screen.findByRole('button', { name: 'Done today: today’s study' });
    expect(done).toHaveProp('accessibilityHint', DONE);
    expect(done).toBeDisabled();
    expect(screen.getAllByText('Done today')).toHaveLength(1);
    expect(screen.getByTestId('home-did-it-tick-0', { includeHiddenElements: true })).toBeTruthy();
    for (const [name, key] of [
      ['yesterday’s study', '-1'],
      ['tomorrow’s study', '1'],
    ] as const) {
      expect(didIt(name)).toHaveProp('accessibilityHint', USED);
      // Greyed out, but a tap says why (the human's request, 2026-12-15).
      expect(didIt(name)).not.toBeDisabled();
      expect(
        screen.getByTestId(`home-did-it-used-${key}`, { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(
        screen.queryByTestId(`home-did-it-tick-${key}`, { includeHiddenElements: true }),
      ).toBeNull();
    }
    expect(screen.getAllByText('Did it')).toHaveLength(2);
    await fireEvent.press(done);
    expect(screen.queryByTestId('home-did-it-hint-0')).toBeNull();
    await fireEvent.press(didIt('yesterday’s study'));
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('home-did-it-hint--1')).toHaveTextContent(
      'You’ve already practiced today. Come back tomorrow.',
    );
  });

  it('greys out every card when today’s share has no study left (6.1k)', async () => {
    fake.rpcResults.practice_status = {
      data: [{ practice_count: 2, done_today: true, today_study_id: null }],
      error: null,
    };
    await readOnThisPhone(TODAY_READ);
    await openHome();
    await waitFor(() => expect(didIt('today’s study')).toHaveProp('accessibilityHint', USED));
    for (const name of ['yesterday’s study', 'today’s study', 'tomorrow’s study']) {
      expect(didIt(name)).not.toBeDisabled();
    }
    await fireEvent.press(didIt('today’s study'));
    expect(screen.getByTestId('home-did-it-hint-0')).toHaveTextContent(
      'You’ve already practiced today. Come back tomorrow.',
    );
    expect(screen.queryByText('Done today')).toBeNull();
  });

  it('gives an open special the button, and the empty Special card none', async () => {
    fake.rpcResults.home_specials = { data: [CHRISTMAS], error: null };
    await openHome();
    expect(await screen.findByText('The Word became flesh')).toBeOnTheScreen();
    expect(didIt('the Christmas special')).toHaveProp('accessibilityHint', ASLEEP);
    expect(screen.queryByTestId('home-special-empty')).toBeNull();
  });

  it('leaves the empty Special card without one', async () => {
    await openHome();
    expect(await screen.findByTestId('home-special-empty')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /^Did it: / })).toHaveLength(3);
  });
});
