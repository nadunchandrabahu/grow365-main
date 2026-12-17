import type { ColorSchemeName } from 'react-native';

import { palette } from './tokens';

/** What the person picks in Settings (R12); stored later as `profiles.theme`. */
export const THEME_PREFERENCES = [
  'system',
  'light',
  'cream',
  'dark',
  'olive',
  'retro',
  'sage',
  'starlight',
  'vineyard',
] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** The themes that actually exist; `system` resolves to light or dark. */
export const THEME_NAMES = [
  'light',
  'cream',
  'dark',
  'olive',
  'retro',
  'sage',
  'starlight',
  'vineyard',
] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

/**
 * Semantic colour roles. Contrast rules for each role are in
 * src/theme/__tests__/themes.test.ts; add a rule there when adding a role.
 */
export type ThemeColors = {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  heading: string;
  link: string;
  /** Orange-family text that stays readable (never raw brand orange on light). */
  textAccent: string;
  textDanger: string;
  primary: string;
  onPrimary: string;
  /** Brand orange fill: streak, highlights. Put `onAccent` text on it. */
  accent: string;
  onAccent: string;
  /** Fill for the one destructive button (Delete my account). Put `onDanger` text on it. */
  danger: string;
  onDanger: string;
  icon: string;
  /** Meaningful orange-family icons, e.g. the streak leaf. */
  iconAccent: string;
  /** Edges of controls such as unselected options and text fields (3:1). */
  outline: string;
  /** Dividers and decorative borders only. */
  border: string;
  /**
   * The dark fade over cover photos (home cards) and behind labels on them. The same in every
   * theme, because photos are. Put `onScrim` text where the fade is (nearly) solid.
   */
  scrim: string;
  onScrim: string;
  /** Brand-blue panel standing in for a missing cover photo; `onScrim` text on it. */
  brandPanel: string;
  /**
   * Sign-in buttons (task 6.1), in each provider's own colours (their guidelines ask for them):
   * Google's neutral button (light or dark to match the theme) and Facebook's blue one.
   */
  googleButton: string;
  onGoogleButton: string;
  googleButtonOutline: string;
  facebookButton: string;
  onFacebookButton: string;
  /** Apple's Sign in with Apple button on Android: black on light themes, white on dark (Apple's rule). */
  appleButton: string;
  onAppleButton: string;
  /**
   * A group's invite QR code (task 6.1d): brand-blue squares on a white card in every theme,
   * because cameras read dark-on-light codes most reliably.
   */
  qrCode: string;
  qrBackground: string;
  /**
   * Unread counts on group tiles, group tabs and the Groups tab (6.1i): red with white numbers
   * in every theme, grey for a muted group.
   */
  badge: string;
  onBadge: string;
  badgeMuted: string;
  onBadgeMuted: string;
};

export type Theme = {
  name: ThemeName;
  /** Light pages or dark ones, for things that come in two versions (Apple's button). */
  scheme: 'light' | 'dark';
  colors: ThemeColors;
  /** Status bar content colour that reads on `background`. */
  statusBarStyle: 'light' | 'dark';
};

const lightText = {
  text: palette.ink,
  textMuted: palette.inkMuted,
  heading: palette.brandBlue,
  link: palette.brandBlue,
  textAccent: palette.orangeText,
  textDanger: palette.dangerLight,
  primary: palette.brandBlue,
  onPrimary: palette.white,
  accent: palette.brandOrange,
  onAccent: palette.ink,
  danger: palette.dangerLight,
  onDanger: palette.white,
  icon: palette.brandBlue,
  iconAccent: palette.orangeText,
  outline: palette.outlineLight,
  border: palette.gray,
  scrim: palette.navy900,
  onScrim: palette.cream,
  brandPanel: palette.brandBlue,
  googleButton: palette.white,
  onGoogleButton: palette.googleInk,
  googleButtonOutline: palette.googleOutline,
  facebookButton: palette.facebookBlue,
  onFacebookButton: palette.white,
  appleButton: palette.appleBlack,
  onAppleButton: palette.white,
  qrCode: palette.brandBlue,
  qrBackground: palette.white,
  badge: palette.badgeRed,
  onBadge: palette.white,
  badgeMuted: palette.badgeGray,
  onBadgeMuted: palette.white,
} as const;

/** The provider buttons and the QR code on light pages (their own colours, in every light theme). */
const lightFixed = {
  googleButton: lightText.googleButton,
  onGoogleButton: lightText.onGoogleButton,
  googleButtonOutline: lightText.googleButtonOutline,
  facebookButton: lightText.facebookButton,
  onFacebookButton: lightText.onFacebookButton,
  appleButton: lightText.appleButton,
  onAppleButton: lightText.onAppleButton,
  qrCode: lightText.qrCode,
  qrBackground: lightText.qrBackground,
  badge: lightText.badge,
  onBadge: lightText.onBadge,
  badgeMuted: lightText.badgeMuted,
  onBadgeMuted: lightText.onBadgeMuted,
} as const;

/** The same on dark pages. */
const darkFixed = {
  googleButton: palette.googleDark,
  onGoogleButton: palette.googleInkDark,
  googleButtonOutline: palette.googleOutlineDark,
  facebookButton: palette.facebookBlue,
  onFacebookButton: palette.white,
  appleButton: palette.white,
  onAppleButton: palette.appleBlack,
  qrCode: palette.brandBlue,
  qrBackground: palette.white,
  badge: palette.badgeRed,
  onBadge: palette.white,
  badgeMuted: palette.badgeGray,
  onBadgeMuted: palette.white,
} as const;

export const themes: Record<ThemeName, Theme> = {
  light: {
    name: 'light',
    scheme: 'light',
    statusBarStyle: 'dark',
    colors: { background: palette.white, surface: palette.cream, ...lightText },
  },
  cream: {
    name: 'cream',
    scheme: 'light',
    statusBarStyle: 'dark',
    colors: { background: palette.cream, surface: palette.white, ...lightText },
  },
  /**
   * Olive (2026-12-04, the human's request): sage paper with white-ish cards, deep olive ink,
   * olive buttons and links, the brand orange for highlights. Covers fade to a deep olive.
   */
  olive: {
    name: 'olive',
    scheme: 'light',
    statusBarStyle: 'dark',
    colors: {
      background: palette.olive100,
      surface: palette.olive50,
      text: palette.olive950,
      textMuted: palette.olive600,
      heading: palette.olive800,
      link: palette.olive700,
      textAccent: palette.orangeText,
      textDanger: palette.dangerLight,
      primary: palette.olive700,
      onPrimary: palette.white,
      accent: palette.brandOrange,
      onAccent: palette.ink,
      danger: palette.dangerLight,
      onDanger: palette.white,
      icon: palette.olive700,
      iconAccent: palette.orangeText,
      outline: palette.olive500,
      border: palette.olive300,
      scrim: palette.oliveScrim,
      onScrim: palette.cream,
      brandPanel: palette.olive700,
      ...lightFixed,
    },
  },
  /**
   * Retro (2026-12-04, the human's request): a warm dark theme like a 1970s record sleeve.
   * Espresso pages, parchment text, mustard headings, teal buttons, the brand orange, and rust
   * panels where a picture is missing.
   */
  retro: {
    name: 'retro',
    scheme: 'dark',
    statusBarStyle: 'light',
    colors: {
      background: palette.espresso900,
      surface: palette.espresso800,
      text: palette.parchment,
      textMuted: palette.parchmentMuted,
      heading: palette.mustard,
      link: palette.teal300,
      textAccent: palette.brandOrange,
      textDanger: palette.dangerDark,
      primary: palette.teal300,
      onPrimary: palette.espresso900,
      accent: palette.brandOrange,
      onAccent: palette.espresso900,
      danger: palette.dangerDark,
      onDanger: palette.espresso900,
      icon: palette.parchment,
      iconAccent: palette.brandOrange,
      outline: palette.retroOutline,
      border: palette.espresso600,
      scrim: palette.espresso950,
      onScrim: palette.parchment,
      brandPanel: palette.rust,
      ...darkFixed,
    },
  },
  /**
   * Sage (6.1am, the human's picture of dark monstera leaves): a dark theme of forest greens,
   * misty text, leaf-green headings and buttons, the brand orange for highlights.
   */
  sage: {
    name: 'sage',
    scheme: 'dark',
    statusBarStyle: 'light',
    colors: {
      background: palette.sage900,
      surface: palette.sage800,
      text: palette.sageMist,
      textMuted: palette.sageMuted,
      heading: palette.sageLeaf,
      link: palette.sageButton,
      textAccent: palette.brandOrange,
      textDanger: palette.dangerDark,
      primary: palette.sageButton,
      onPrimary: palette.sage900,
      accent: palette.brandOrange,
      onAccent: palette.sage900,
      danger: palette.dangerDark,
      onDanger: palette.sage900,
      icon: palette.sageMist,
      iconAccent: palette.brandOrange,
      outline: palette.sageOutline,
      border: palette.sage700,
      scrim: palette.sageScrim,
      onScrim: palette.sageMist,
      brandPanel: palette.sage600,
      ...darkFixed,
    },
  },
  /**
   * Starlight (6.1am, the human's picture of a starry night over pines and a full moon; named by
   * Claude, as the human asked): midnight-blue pages, starlit text, mauve headings, lavender
   * buttons, violet panels, the brand orange for highlights.
   */
  starlight: {
    name: 'starlight',
    scheme: 'dark',
    statusBarStyle: 'light',
    colors: {
      background: palette.night900,
      surface: palette.night800,
      text: palette.starlit,
      textMuted: palette.starlitMuted,
      heading: palette.mauve300,
      link: palette.lavender300,
      textAccent: palette.brandOrange,
      textDanger: palette.dangerDark,
      primary: palette.lavender300,
      onPrimary: palette.night900,
      accent: palette.brandOrange,
      onAccent: palette.night900,
      danger: palette.dangerDark,
      onDanger: palette.night900,
      icon: palette.starlit,
      iconAccent: palette.brandOrange,
      outline: palette.lavender500,
      border: palette.violet700,
      scrim: palette.night950,
      onScrim: palette.starlit,
      brandPanel: palette.violet700,
      ...darkFixed,
    },
  },
  /**
   * Vineyard (6.1am, the human's wine-and-wheat colours; named by Claude, as the human asked,
   * after the vine of John 15): wheat pages, warm brown ink, wine headings and buttons, gold
   * dividers, the brand orange for highlights.
   */
  vineyard: {
    name: 'vineyard',
    scheme: 'light',
    statusBarStyle: 'dark',
    colors: {
      background: palette.wheat100,
      surface: palette.wheat50,
      text: palette.vineBrown,
      textMuted: palette.vineMuted,
      heading: palette.wine700,
      link: palette.wine700,
      textAccent: palette.orangeText,
      textDanger: palette.dangerLight,
      primary: palette.wine700,
      onPrimary: palette.white,
      accent: palette.brandOrange,
      onAccent: palette.ink,
      danger: palette.dangerLight,
      onDanger: palette.white,
      icon: palette.wine700,
      iconAccent: palette.orangeText,
      outline: palette.vineOutline,
      border: palette.gold200,
      scrim: palette.wineScrim,
      onScrim: palette.wheat100,
      brandPanel: palette.wine900,
      ...lightFixed,
    },
  },
  dark: {
    name: 'dark',
    scheme: 'dark',
    statusBarStyle: 'light',
    colors: {
      background: palette.navy900,
      surface: palette.navy800,
      text: palette.cream,
      textMuted: palette.slate200,
      heading: palette.cream,
      link: palette.sky300,
      textAccent: palette.brandOrange,
      textDanger: palette.dangerDark,
      primary: palette.sky300,
      onPrimary: palette.navy900,
      accent: palette.brandOrange,
      onAccent: palette.navy900,
      danger: palette.dangerDark,
      onDanger: palette.navy900,
      icon: palette.cream,
      iconAccent: palette.brandOrange,
      outline: palette.outlineDark,
      border: palette.navy600,
      scrim: palette.navy900,
      onScrim: palette.cream,
      brandPanel: palette.brandBlue,
      ...darkFixed,
    },
  },
};

/** `system` follows the phone; anything the phone doesn't report as dark is light. */
export function resolveThemeName(
  preference: ThemePreference,
  systemScheme: ColorSchemeName | 'unspecified' | null | undefined,
): ThemeName {
  if (preference !== 'system') return preference;
  return systemScheme === 'dark' ? 'dark' : 'light';
}
