import { Icon } from '@/components/Icon';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { brandHeroBackground, HeroMonogram } from '@/components/BrandHero';
import { memberCountLabel, type Group } from '@/features/groups/api/groups';
import { LockMark } from '@/features/groups/components/GroupRow';
import { EVERYONE_FACT, panelAngle } from '@/features/groups/components/GroupTile';
import { initialOf } from '@/features/groups/lib/initial';
import { useTheme } from '@/theme';

/**
 * A group's member count and whether it asks for a password, as two quiet chips (UI refresh,
 * 2026-12-11), on a group's page and in Group info.
 */
export function GroupFactChips({
  group,
  lockTestID,
  accessTestID,
}: {
  group: Pick<Group, 'memberCount' | 'hasPassword' | 'everyone'>;
  lockTestID?: string;
  accessTestID?: string;
}) {
  const { spacing } = useTheme();
  if (group.everyone) {
    // Lou's updates (6.1l): nobody joins it, everyone's in it.
    return (
      <View style={[styles.line, { gap: spacing.sm }]}>
        <FactChip
          icon={<ChipSymbol kind="members" />}
          label={EVERYONE_FACT}
          testID={accessTestID}
        />
      </View>
    );
  }
  return (
    <View style={[styles.line, { gap: spacing.sm }]}>
      <FactChip icon={<ChipSymbol kind="members" />} label={memberCountLabel(group.memberCount)} />
      <FactChip
        icon={
          group.hasPassword ? (
            <LockMark testID={lockTestID} size={14} />
          ) : (
            <ChipSymbol kind="open" />
          )
        }
        label={group.hasPassword ? 'Asks for a password to join' : 'Open to everyone'}
        testID={accessTestID}
      />
    </View>
  );
}

function ChipSymbol({ kind }: { kind: 'members' | 'open' }) {
  const { colors } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon
        name={
          kind === 'members'
            ? { ios: 'person.2.fill', android: 'group' }
            : { ios: 'globe', android: 'public' }
        }
        size={14}
        tintColor={colors.textMuted}
      />
    </View>
  );
}

function FactChip({ icon, label, testID }: { icon: ReactNode; label: string; testID?: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      style={[
        styles.chip,
        {
          gap: spacing.xs + spacing.xxs,
          paddingVertical: spacing.xs + spacing.xxs,
          paddingHorizontal: spacing.md,
          borderRadius: radii.pill,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {icon}
      <Text testID={testID} style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
    </View>
  );
}

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
/** The letter settles in once as the screen opens (none with Reduce Motion). */
const SETTLE = {
  from: { opacity: 0, transform: [{ scale: 0.92 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
};

/**
 * A picture-less group's stand-in cover: its first letter in a frosted ring on the brand hero,
 * lit from the same angle as its Discover tile, so the tile and the group's screens match.
 * Decorative; the name is written below it.
 */
export function GroupLetterHero({
  group,
  size = 88,
  testID,
  style,
}: {
  group: Pick<Group, 'id' | 'name'>;
  size?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <View
      testID={testID}
      style={[
        styles.hero,
        {
          backgroundColor: colors.brandPanel,
          experimental_backgroundImage: brandHeroBackground(colors, panelAngle(group.id)),
        },
        style,
      ]}
    >
      <Animated.View
        style={
          reduceMotion
            ? null
            : {
                animationName: SETTLE,
                animationDuration: 480,
                animationTimingFunction: EASE_OUT,
                animationFillMode: 'backwards',
              }
        }
      >
        <HeroMonogram letter={initialOf(group.name)} size={size} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: { alignItems: 'center', justifyContent: 'center' },
});
