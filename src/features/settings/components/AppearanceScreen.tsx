import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useChooseTheme } from '@/features/settings/api/theme';
import { THEME_PREFERENCES, themes, useTheme, type ThemeName, type ThemePreference } from '@/theme';

export const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  cream: 'Cream',
  dark: 'Dark',
  olive: 'Olive',
  retro: 'Retro',
  sage: 'Sage',
  starlight: 'Starlight',
  vineyard: 'Vineyard',
};

const DESCRIPTIONS: Record<ThemePreference, string> = {
  system: 'Matches your phone’s light or dark setting.',
  light: 'White pages with blue headings.',
  cream: 'Warm cream pages with blue headings.',
  dark: 'Deep navy pages for low light.',
  olive: 'Soft sage pages with deep olive headings.',
  retro: 'Warm brown pages with mustard and teal, for low light.',
  sage: 'Deep forest greens with soft leaf-green headings, for low light.',
  starlight: 'Midnight blue with lavender and mauve, like a starry night.',
  vineyard: 'Warm wheat pages with deep wine-red headings.',
};

/**
 * Profile → Appearance (R12; task 5.2). The choice applies at once, is remembered on this phone
 * and saved to the account. Studies keep their own Adobe Express design in every theme.
 */
export function AppearanceScreen() {
  const { colors, spacing, typography, preference } = useTheme();
  const { choose, saveFailed } = useChooseTheme();

  return (
    <SafeAreaView
      testID="appearance-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}>
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Appearance
          </Text>
          <Text style={[typography.body, { color: colors.textMuted }]}>
            Choose how Grow365 looks. Studies keep their own design.
          </Text>
        </View>

        <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={{ gap: spacing.sm }}>
          {THEME_PREFERENCES.map((option) => (
            <ThemeOption
              key={option}
              option={option}
              selected={option === preference}
              onSelect={() => choose(option)}
            />
          ))}
        </View>

        {saveFailed ? (
          <Text
            testID="appearance-not-synced"
            accessibilityLiveRegion="polite"
            style={[typography.caption, { color: colors.textMuted }]}
          >
            Saved on this phone. It’ll be saved to your account next time you’re online.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function ThemeOption({
  option,
  selected,
  onSelect,
}: {
  option: ThemePreference;
  selected: boolean;
  onSelect: () => void;
}) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={`theme-option-${option}`}
      accessibilityRole="radio"
      accessibilityLabel={`${THEME_LABELS[option]} theme`}
      accessibilityHint={DESCRIPTIONS[option]}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      style={({ pressed }) => [
        styles.option,
        {
          minHeight: minTouchTarget,
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <ThemePreview option={option} />
      <View style={[styles.optionText, { gap: spacing.xxs }]}>
        <Text style={[typography.label, { color: colors.text }]}>{THEME_LABELS[option]}</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {DESCRIPTIONS[option]}
        </Text>
      </View>
      <RadioMark selected={selected} />
    </Pressable>
  );
}

function RadioMark({ selected }: { selected: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[
        styles.radio,
        {
          borderColor: selected ? colors.primary : colors.outline,
          backgroundColor: selected ? colors.primary : 'transparent',
        },
      ]}
    >
      {selected ? <View style={[styles.radioDot, { backgroundColor: colors.onPrimary }]} /> : null}
    </View>
  );
}

/**
 * A tiny page drawn in the theme's own colours: background, a card, a heading line, a button
 * and the orange accent. System shows light and dark side by side. Decorative only.
 */
function ThemePreview({ option }: { option: ThemePreference }) {
  const { radii, colors } = useTheme();
  const halves: ThemeName[] = option === 'system' ? ['light', 'dark'] : [option];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.preview, { borderRadius: radii.sm, borderColor: colors.border }]}
    >
      {halves.map((name) => {
        const c = themes[name].colors;
        return (
          <View key={name} style={[styles.previewHalf, { backgroundColor: c.background }]}>
            <View style={[styles.previewCard, { backgroundColor: c.surface }]}>
              <View style={[styles.previewHeading, { backgroundColor: c.heading }]} />
              <View style={styles.previewRow}>
                <View style={[styles.previewButton, { backgroundColor: c.primary }]} />
                <View style={[styles.previewAccent, { backgroundColor: c.accent }]} />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const PREVIEW_WIDTH = 64;
const PREVIEW_HEIGHT = 48;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', borderWidth: 2 },
  optionText: { flex: 1 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  preview: {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewHalf: { flex: 1, padding: 6, justifyContent: 'center' },
  previewCard: { flex: 1, borderRadius: 4, padding: 4, gap: 4, justifyContent: 'center' },
  previewHeading: { height: 4, width: '80%', borderRadius: 2 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  previewButton: { height: 6, flex: 1, borderRadius: 3 },
  previewAccent: { width: 6, height: 6, borderRadius: 3 },
});
