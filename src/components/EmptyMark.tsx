import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { brandHeroBackground } from '@/components/BrandHero';
import type { RowIcon } from '@/components/InfoList';
import { useTheme, withAlpha } from '@/theme';

/** The marks the empty screens use: an SF Symbol on iOS and a Material Symbol on Android. */
export const EMPTY_ICONS = {
  groups: { ios: 'person.3.fill', android: 'groups' },
  journal: { ios: 'square.and.pencil', android: 'edit_note' },
  bookmark: { ios: 'bookmark.fill', android: 'bookmark' },
  messages: { ios: 'bubble.left.and.bubble.right.fill', android: 'forum' },
  question: { ios: 'questionmark.bubble.fill', android: 'help' },
  prayer: { ios: 'heart.fill', android: 'volunteer_activism' },
  search: { ios: 'magnifyingglass', android: 'search' },
} as const satisfies Record<string, RowIcon>;

/**
 * The picture at the top of an empty screen (UI refresh, 2026-12-11): what belongs here, as a
 * symbol on a small tile of the brand hero's daybreak, so an empty list starts with something
 * to look at and reads as part of Grow365. Decorative; the title beside it says the same.
 */
export function EmptyMark({ icon, size = 64 }: { icon: RowIcon; size?: number }) {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size >= 56 ? radii.lg + 4 : radii.lg,
          backgroundColor: colors.brandPanel,
          experimental_backgroundImage: brandHeroBackground(colors),
          boxShadow: `0px 8px 20px ${withAlpha(colors.scrim, 0.22)}`,
        },
      ]}
    >
      <SymbolView name={icon} size={Math.round(size * 0.44)} tintColor={colors.onScrim} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
