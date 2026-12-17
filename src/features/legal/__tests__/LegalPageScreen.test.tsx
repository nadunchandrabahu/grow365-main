import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { Linking, ScrollView } from 'react-native';

import {
  findLegalPage,
  isLegalSlug,
  legalLinkTarget,
  legalPath,
  legalSections,
} from '@/features/legal/lib/pages';
import { getEnv, requireEnv, type EnvResult } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { APP_ROUTES } from '@/test/appRoutes';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

// The legal pages built into the app (the human's request, 2026-12-17): open signed in or out,
// in every build, without the ministry's website.
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getEnv: jest.fn(),
  requireEnv: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  getSupabase: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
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

let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.mocked(getEnv).mockReturnValue(VALID_ENV);
  if (VALID_ENV.ok) jest.mocked(requireEnv).mockReturnValue(VALID_ENV.env);
  jest.mocked(getSupabase).mockReturnValue(createFakeSupabase(null).client);
  jest.mocked(WebBrowser.openBrowserAsync).mockClear();
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

async function open(url: string) {
  await renderRouter(APP_ROUTES, { initialUrl: url });
}

describe('pages and links', () => {
  it('knows the five pages and nothing else', () => {
    expect(
      ['privacy', 'terms', 'faq', 'support', 'delete-account', 'child-safety'].every(isLegalSlug),
    ).toBe(true);
    expect(isLegalSlug('pricing')).toBe(false);
    expect(isLegalSlug(undefined)).toBe(false);
    expect(findLegalPage('../privacy')).toBeNull();
    expect(findLegalPage(['privacy'])).toBeNull();
    expect(findLegalPage('privacy')?.title).toBe('Privacy Policy');
    expect(legalPath('child-safety')).toEqual({
      pathname: '/legal/[page]',
      params: { page: 'child-safety' },
    });
  });

  it.each([
    ['terms', { kind: 'page', slug: 'terms' }],
    [
      'https://www.adobe.com/privacy.html',
      { kind: 'web', url: 'https://www.adobe.com/privacy.html' },
    ],
    ['mailto:support@grow365.net', { kind: 'email', url: 'mailto:support@grow365.net' }],
    ['http://example.com', null],
    ['javascript:alert(1)', null],
    ['pricing', null],
  ])('sends %s to %j', (href, target) => {
    expect(legalLinkTarget(href)).toEqual(target);
  });

  it('lists the Privacy Policy’s sections for "On this page"', () => {
    const page = findLegalPage('privacy');
    if (page === null) throw new Error('no Privacy Policy');
    expect(legalSections(page).map((section) => section.text)).toEqual([
      'What we collect',
      'How we use it',
      'Who can see what',
      'Service providers',
      'How long we keep it',
      'Your choices and rights',
      'Security',
      'Children',
      'Where information is processed',
      'Changes to this policy',
      'Contact',
    ]);
  });
});

describe('a legal page', () => {
  it('opens signed out with its title, date, summary, sections and the ministry’s gaps', async () => {
    await open('/legal/privacy');

    expect(await screen.findByTestId('legal-page-privacy')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Privacy Policy' })).toBeOnTheScreen();
    expect(screen.getByTestId('legal-effective')).toHaveTextContent(
      'Effective date to be confirmed',
      { exact: false },
    );
    expect(screen.getByTestId('legal-summary')).toHaveTextContent(/Your journal is private\./);
    expect(screen.getByRole('header', { name: 'How long we keep it' })).toBeOnTheScreen();
    // The gaps say what's missing, to screen readers too.
    const gaps = screen.getAllByText(/legal name to be confirmed/);
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps[0].props.accessibilityHint).toBe('To be confirmed by the ministry');
  });

  it('jumps from "On this page" to a section', async () => {
    await open('/legal/privacy');
    const contents = await screen.findByTestId('legal-contents');
    expect(within(contents).getAllByRole('button')).toHaveLength(11);
    // The heading's place is measured within the text, which starts further down the page.
    await fireEvent(screen.getByTestId('legal-text'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 900, width: 300, height: 9000 } },
    });
    await fireEvent(screen.getByTestId('legal-section-security'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 2400, width: 300, height: 32 } },
    });
    // The test renderer's ScrollView shares one scrollTo mock across instances.
    const scrollTo = (ScrollView.prototype as unknown as { scrollTo: jest.Mock }).scrollTo;
    scrollTo.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to Security' }));
    // Just above the heading (12 points of room).
    expect(scrollTo).toHaveBeenCalledWith({ y: 900 + 2400 - 12, animated: true });
  });

  it('leaves "On this page" out of short pages', async () => {
    await open('/legal/delete-account');
    expect(await screen.findByTestId('legal-page-delete-account')).toBeOnTheScreen();
    expect(screen.queryByTestId('legal-contents')).toBeNull();
    expect(screen.queryByTestId('legal-effective')).toBeNull();
  });

  it('opens another page from a link in the text', async () => {
    await open('/legal/privacy');
    await screen.findByTestId('legal-page-privacy');
    // The first is in the text ("see our Child Safety Standards"); the last is in More from Grow365.
    await fireEvent.press(screen.getAllByRole('link', { name: 'Child Safety Standards' })[0]);

    expect(await screen.findByTestId('legal-page-child-safety')).toBeOnTheScreen();
    expect(screen).toHavePathname('/legal/child-safety');
    await act(async () => router.back());
    expect(await screen.findByTestId('legal-page-privacy')).toBeOnTheScreen();
  });

  it('lists the other pages and the support email at the end', async () => {
    await open('/legal/terms');
    const more = await screen.findByTestId('legal-more');
    expect(within(more).queryByRole('link', { name: 'Terms of Use' })).toBeNull();
    for (const name of [
      'Privacy Policy',
      'Help and contact',
      'Delete your account',
      'Child Safety Standards',
    ]) {
      expect(within(more).getByRole('link', { name })).toBeOnTheScreen();
    }

    await fireEvent.press(within(more).getByRole('link', { name: 'Help and contact' }));
    expect(await screen.findByTestId('legal-page-support')).toBeOnTheScreen();
  });

  it('opens email links in the mail app, not the browser', async () => {
    await open('/legal/support');
    await fireEvent.press(await screen.findByRole('link', { name: 'Email support@grow365.net' }));
    expect(openURL).toHaveBeenCalledWith('mailto:support@grow365.net');

    await fireEvent.press(screen.getAllByRole('link', { name: 'support@grow365.net' })[0]);
    expect(openURL).toHaveBeenCalledTimes(2);
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it('stays put when no mail app can open the address', async () => {
    openURL.mockRejectedValue(new Error('No app'));
    await open('/legal/support');
    await fireEvent.press(await screen.findByRole('link', { name: 'Email support@grow365.net' }));
    expect(screen.getByTestId('legal-page-support')).toBeOnTheScreen();
  });

  it('opens signed in too, without leaving for Welcome', async () => {
    jest
      .mocked(getSupabase)
      .mockReturnValue(createFakeSupabase(fakeSession('alice@test.local')).client);
    await open('/legal/terms');
    expect(await screen.findByTestId('legal-page-terms')).toBeOnTheScreen();
    expect(screen).toHavePathname('/legal/terms');
  });

  it('says so for an address that isn’t one of the pages', async () => {
    await open('/legal/pricing');
    expect(await screen.findByTestId('legal-not-found')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Page not found' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeOnTheScreen();
  });
});
