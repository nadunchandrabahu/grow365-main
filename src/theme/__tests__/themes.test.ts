import { contrastRatio } from '@/theme/contrast';
import {
  THEME_NAMES,
  THEME_PREFERENCES,
  resolveThemeName,
  themes,
  type ThemeColors,
} from '@/theme/themes';
import { palette } from '@/theme/tokens';

type ColorToken = keyof ThemeColors;

// WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text, icons and the edges of controls.
const BODY_TEXT = 4.5;
const LARGE_TEXT_OR_ICON = 3;

const BACKGROUNDS: ColorToken[] = ['background', 'surface'];

/** Every pairing the UI is allowed to use, with its minimum contrast. */
const REQUIREMENTS: { fg: ColorToken; bg: ColorToken; min: number; use: string }[] = [
  ...(['text', 'textMuted', 'heading', 'link', 'textAccent', 'textDanger'] as const).flatMap((fg) =>
    BACKGROUNDS.map((bg) => ({ fg, bg, min: BODY_TEXT, use: 'body text' })),
  ),
  { fg: 'onPrimary', bg: 'primary', min: BODY_TEXT, use: 'text on primary buttons' },
  { fg: 'onAccent', bg: 'accent', min: BODY_TEXT, use: 'text on orange fills' },
  { fg: 'onDanger', bg: 'danger', min: BODY_TEXT, use: 'text on destructive buttons' },
  { fg: 'onScrim', bg: 'scrim', min: BODY_TEXT, use: 'text over cover photos, on the fade' },
  { fg: 'onScrim', bg: 'brandPanel', min: BODY_TEXT, use: 'text on the missing-cover panel' },
  { fg: 'onGoogleButton', bg: 'googleButton', min: BODY_TEXT, use: 'the Google button label' },
  {
    fg: 'onFacebookButton',
    bg: 'facebookButton',
    min: BODY_TEXT,
    use: 'the Facebook button label',
  },
  {
    fg: 'onAppleButton',
    bg: 'appleButton',
    min: BODY_TEXT,
    use: 'the Apple button label (Android)',
  },
  // Scanners want strong contrast; 7:1 keeps a wide margin over what they need.
  { fg: 'qrCode', bg: 'qrBackground', min: 7, use: 'the invite QR code' },
  { fg: 'onBadge', bg: 'badge', min: BODY_TEXT, use: 'unread counts (6.1i)' },
  { fg: 'onBadgeMuted', bg: 'badgeMuted', min: BODY_TEXT, use: 'unread counts in muted groups' },
  ...BACKGROUNDS.map((bg) => ({
    fg: 'googleButtonOutline' as const,
    bg,
    min: LARGE_TEXT_OR_ICON,
    use: 'the Google button edge',
  })),
  ...(['icon', 'iconAccent', 'outline', 'primary'] as const).flatMap((fg) =>
    BACKGROUNDS.map((bg) => ({ fg, bg, min: LARGE_TEXT_OR_ICON, use: 'icons and control edges' })),
  ),
];

/** Tokens that never carry meaning on their own (dividers, decorative fills). */
const DECORATIVE: ColorToken[] = ['border', 'accent'];

describe.each(THEME_NAMES)('%s theme', (name) => {
  const { colors } = themes[name];

  it.each(REQUIREMENTS)('$fg on $bg ≥ $min:1 ($use)', ({ fg, bg, min }) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });

  it('has a contrast rule or a decorative label for every colour token', () => {
    const covered = new Set<ColorToken>([
      ...REQUIREMENTS.flatMap((r) => [r.fg, r.bg]),
      ...DECORATIVE,
    ]);
    const tokens = Object.keys(colors) as ColorToken[];
    expect(tokens.filter((token) => !covered.has(token))).toEqual([]);
  });

  it('uses brand orange as an accent fill', () => {
    expect(colors.accent).toBe(palette.brandOrange);
  });
});

describe('brand rules (SPEC §8)', () => {
  it('never uses brand orange as text or a meaningful icon on a light background', () => {
    for (const name of THEME_NAMES.filter((n) => themes[n].scheme === 'light')) {
      const { colors } = themes[name];
      for (const token of [
        'text',
        'textMuted',
        'heading',
        'link',
        'textAccent',
        'icon',
        'iconAccent',
      ] as const) {
        expect(colors[token]).not.toBe(palette.brandOrange);
      }
    }
  });

  it('uses brand blue for primary actions on light backgrounds', () => {
    expect(themes.light.colors.primary).toBe(palette.brandBlue);
    expect(themes.cream.colors.primary).toBe(palette.brandBlue);
  });

  it('gives the cream theme a cream background and the dark theme navy', () => {
    expect(themes.light.colors.background).toBe(palette.white);
    expect(themes.cream.colors.background).toBe(palette.cream);
    expect(themes.dark.colors.background).toBe(palette.navy900);
  });

  it('gives Olive sage pages with olive buttons, and Retro espresso pages with teal ones', () => {
    expect(themes.olive.colors.background).toBe(palette.olive100);
    expect(themes.olive.colors.primary).toBe(palette.olive700);
    expect(themes.retro.colors.background).toBe(palette.espresso900);
    expect(themes.retro.colors.primary).toBe(palette.teal300);
    expect(themes.retro.colors.heading).toBe(palette.mustard);
  });

  it('builds Sage, Starlight and Vineyard from the human’s pictures (6.1am)', () => {
    // Sage: forest greens (#172621, #4D734C, #3B593F, #0D0D0D from the picture).
    expect(themes.sage.colors.background).toBe(palette.sage900);
    expect(themes.sage.colors.brandPanel).toBe(palette.sage600);
    expect(themes.sage.colors.border).toBe(palette.sage700);
    expect(themes.sage.colors.scrim).toBe(palette.sageScrim);
    // Starlight: a night sky (#0B1C48, #4C3971, #8B79A9, #C5A5BC).
    expect(themes.starlight.colors.background).toBe(palette.night900);
    expect(themes.starlight.colors.brandPanel).toBe(palette.violet700);
    expect(themes.starlight.colors.outline).toBe(palette.lavender500);
    expect(themes.starlight.colors.heading).toBe(palette.mauve300);
    // Vineyard: wine and wheat (#541220, #7F2333, #B5922D, #F0E3C8, #3B2C2A).
    expect(themes.vineyard.colors.background).toBe(palette.wheat100);
    expect(themes.vineyard.colors.primary).toBe(palette.wine700);
    expect(themes.vineyard.colors.heading).toBe(palette.wine700);
    expect(themes.vineyard.colors.brandPanel).toBe(palette.wine900);
    expect(themes.vineyard.colors.text).toBe(palette.vineBrown);
  });

  it('marks each theme light or dark, matching its status bar', () => {
    expect(THEME_NAMES.map((n) => [n, themes[n].scheme])).toEqual([
      ['light', 'light'],
      ['cream', 'light'],
      ['dark', 'dark'],
      ['olive', 'light'],
      ['retro', 'dark'],
      ['sage', 'dark'],
      ['starlight', 'dark'],
      ['vineyard', 'light'],
    ]);
    for (const name of THEME_NAMES) {
      const { scheme, statusBarStyle } = themes[name];
      // Dark pages want light status-bar content, and the other way round.
      expect(statusBarStyle).toBe(scheme === 'dark' ? 'light' : 'dark');
    }
  });

  it('draws Apple’s button black on light themes and white on dark ones (Apple’s rule)', () => {
    for (const name of THEME_NAMES) {
      const { scheme, colors } = themes[name];
      expect(colors.appleButton).toBe(scheme === 'dark' ? palette.white : palette.appleBlack);
    }
  });

  it('only uses colours from the palette', () => {
    const allowed = new Set<string>(Object.values(palette));
    for (const name of THEME_NAMES) {
      for (const [token, value] of Object.entries(themes[name].colors)) {
        expect({ token, value, inPalette: allowed.has(value) }).toEqual({
          token,
          value,
          inPalette: true,
        });
      }
    }
  });
});

describe('resolveThemeName (R12)', () => {
  it('offers System, Light, Cream, Dark, Olive, Retro, Sage, Starlight and Vineyard', () => {
    expect(THEME_PREFERENCES).toEqual([
      'system',
      'light',
      'cream',
      'dark',
      'olive',
      'retro',
      'sage',
      'starlight',
      'vineyard',
    ]);
  });

  it.each([
    ['system', 'dark', 'dark'],
    ['system', 'light', 'light'],
    ['system', null, 'light'],
    ['system', 'unspecified', 'light'],
    ['light', 'dark', 'light'],
    ['cream', 'dark', 'cream'],
    ['dark', 'light', 'dark'],
    ['olive', 'dark', 'olive'],
    ['retro', 'light', 'retro'],
    ['sage', 'light', 'sage'],
    ['starlight', 'light', 'starlight'],
    ['vineyard', 'dark', 'vineyard'],
  ] as const)('preference %s with phone set to %s → %s', (preference, scheme, expected) => {
    expect(resolveThemeName(preference, scheme)).toBe(expected);
  });
});
