/**
 * Design tokens (SPEC §8). Components never use hex values or raw numbers for
 * colour, spacing, radii or type; they read these through `useTheme()`.
 */

/**
 * Every colour the app may use. Themes pick from this list only
 * (src/theme/__tests__/themes.test.ts enforces it). Ratios are WCAG contrast.
 */
export const palette = {
  // Brand (Grow365 2026 Branding)
  brandBlue: '#004080', // white on it 10.3:1
  brandOrange: '#F7971C', // fills and accents only on light backgrounds (2.2:1 on white)
  cream: '#F5F0E6',
  gray: '#C8C8C8', // dividers only (1.7:1 on white)
  white: '#FFFFFF',

  // Derived
  navy900: '#0A1A2F', // dark background; cream on it 15.4:1
  navy800: '#13294A', // dark surface
  navy600: '#2A3F5F', // dark dividers
  ink: '#1A1A1A', // body text on light; on orange 7.8:1
  inkMuted: '#555555', // secondary text on light (6.6:1 on cream)
  outlineLight: '#767676', // control edges on light (4.0:1 on cream)
  outlineDark: '#8796AD', // control edges on dark (4.9:1 on navy800)
  slate200: '#B8C2D0', // secondary text on dark (8.1:1 on navy800)
  sky300: '#8CC4FF', // brand-blue tint for actions and links on dark (7.9:1 on navy800)
  // Orange text on light surfaces. SPEC §8 suggested #B35F00, but that is 4.1:1 on
  // cream; #9A5200 passes on both white (5.9:1) and cream (5.2:1).
  orangeText: '#9A5200',
  dangerLight: '#A12B2B', // 6.4:1 on cream
  dangerDark: '#FF8A80', // 6.4:1 on navy800
  // Unread badges (6.1i): the usual red count in every theme, white on it 5.0:1; grey when the
  // group is muted (white on it 5.4:1).
  badgeRed: '#D32F2F',
  badgeGray: '#5F6B7A',

  // Olive theme (2026-12-04): sage paper, deep olive ink and buttons, the brand orange as its
  // accent. "I am like a green olive tree in the house of God" (Psalm 52:8).
  olive50: '#FAFBF4', // olive surface (cards)
  olive100: '#EEF0E2', // olive background
  olive300: '#D3D7C0', // olive dividers only
  olive500: '#6E745C', // olive control edges (4.2:1 on olive100)
  olive600: '#4F5640', // olive secondary text (6.6:1 on olive100)
  olive700: '#4A5E1C', // olive buttons, links, icons and picture panels; white on it 7.2:1
  olive800: '#344419', // olive headings (9.2:1 on olive100)
  olive950: '#1F2415', // olive body text (13.8:1 on olive100)
  oliveScrim: '#1C2310', // the fade over covers in Olive; cream on it 14.3:1

  // Retro theme (2026-12-04): a 1970s den. Espresso brown, parchment text, mustard headings,
  // teal buttons and the brand orange.
  espresso950: '#1A110B', // the fade over covers in Retro
  espresso900: '#241911', // retro background
  espresso800: '#33241A', // retro surface (cards)
  espresso600: '#5A4330', // retro dividers only
  parchment: '#F3E4C6', // retro text and icons (11.9:1 on espresso800)
  parchmentMuted: '#D2BC97', // retro secondary text (8.1:1 on espresso800)
  retroOutline: '#A48C6E', // retro control edges (4.7:1 on espresso800)
  mustard: '#F2C14E', // retro headings (8.9:1 on espresso800)
  teal300: '#7FD1BE', // retro buttons and links (8.4:1 on espresso800); espresso on it 9.6:1
  rust: '#9A3F14', // retro picture panels; parchment on it 5.4:1

  // Sign-in buttons (task 6.1): the providers' own brand colours, from their button guidelines.
  googleInk: '#1F1F1F', // Google's label on its light button
  googleOutline: '#747775', // Google's light button edge
  googleDark: '#131314', // Google's dark button
  googleInkDark: '#E3E3E3', // Google's label on its dark button
  googleOutlineDark: '#8E918F', // Google's dark button edge
  facebookBlue: '#0866FF', // Meta's brand blue; white on it 4.8:1
  appleBlack: '#000000', // Apple's black Sign in with Apple button (light backgrounds)
} as const;

/** 4-point spacing scale. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 16,
  /** Large cards (the home study cards). */
  xl: 24,
  pill: 999,
} as const;

/** Smallest touch target (Apple HIG 44pt; Android asks for 48dp, so we use 48). */
export const minTouchTarget = 48;

/**
 * Lexend faces, loaded in the root layout by `useFonts` from @expo-google-fonts/lexend.
 * Each weight is its own family name, so never combine these with `fontWeight`
 * (Android would fake a bolder weight on top).
 */
export const fontFamilies = {
  regular: 'Lexend_400Regular',
  medium: 'Lexend_500Medium',
  semiBold: 'Lexend_600SemiBold',
} as const;

/** Type scale. Sizes are in points and scale with the phone's text size setting. */
export const typography = {
  display: { fontFamily: fontFamilies.semiBold, fontSize: 34, lineHeight: 42 },
  title: { fontFamily: fontFamilies.semiBold, fontSize: 24, lineHeight: 32 },
  heading: { fontFamily: fontFamilies.medium, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fontFamilies.medium, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18 },
} as const;
