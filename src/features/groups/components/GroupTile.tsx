import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cubicBezier,
  Easing,
  FadeInDown,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';

import { memberCountLabel, type Group, type GroupRole } from '@/features/groups/api/groups';
import { initialOf } from '@/features/groups/lib/initial';
import { useTheme, withAlpha } from '@/theme';

const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** The picture's shape on a tile. Pictures are saved 16:9; 4:3 crops a little off each side. */
export const TILE_MEDIA_ASPECT = 4 / 3;
/** Only the first screenful rises in when a list appears; tiles further down just show. */
const STAGGERED = 6;

/** The entrance for the tile at `index`: a short rise and fade, one after another. */
function entranceFor(index: number) {
  if (index >= STAGGERED) return undefined;
  return FadeInDown.duration(260)
    .delay(index * 40)
    .easing(EASE_OUT)
    .reduceMotion(ReduceMotion.System);
}

/**
 * The same group always gets the same angle of light on its picture-less panel, so two
 * picture-less groups side by side don't look identical.
 */
function panelAngle(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 360;
  return 120 + (hash % 5) * 20;
}

/**
 * One group in the My groups and Discover grids (redesign, 2026-12-03): a card with the group's
 * picture on top (or its first letter on a brand-blue panel), then the name, the opening of the
 * description, how many people are in it and the person's place in it. A lock on the picture marks
 * groups that ask for a password. Press feedback is a small settle (UI thread); tiles rise in one
 * after another when the list appears (first screenful only; a fade alone with Reduce Motion).
 */
export function GroupTile({
  group,
  testID,
  role,
  markJoined = true,
  index,
  width,
  onPress,
}: {
  group: Group;
  testID: string;
  /** The person's place in the group, or null when they aren't in it. */
  role: GroupRole | null;
  /** Say "Joined" on groups the person is in (Discover); off in My groups. */
  markJoined?: boolean;
  /** Position in the list, for the entrance's order. */
  index: number;
  width: number;
  onPress: () => void;
}) {
  const { colors, spacing, typography, radii } = useTheme();
  const reduceMotion = useReducedMotion();
  // "Joined" helps in Discover; in My groups every group is joined, so only ownership is said.
  const standing =
    role === 'owner'
      ? 'You started this group'
      : role === 'admin'
        ? 'You’re an admin'
        : role && markJoined
          ? 'Joined'
          : null;
  const label = [
    group.name,
    group.hasPassword ? 'Asks for a password' : null,
    memberCountLabel(group.memberCount),
    standing,
  ]
    .filter(Boolean)
    .join('. ');
  const description = group.description.trim().replace(/\s+/g, ' ');

  return (
    <Animated.View entering={entranceFor(index)} style={{ width }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens the group"
        onPress={onPress}
        pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }}
        style={styles.fill}
      >
        {({ pressed }) => (
          <Animated.View
            style={[
              styles.card,
              {
                borderRadius: radii.lg,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed && !reduceMotion ? 0.97 : 1 }],
                transitionProperty: ['transform', 'opacity'],
                transitionDuration: 160,
                transitionTimingFunction: CSS_EASE_OUT,
              },
            ]}
          >
            <TileMedia group={group} testID={testID} />
            <View style={[styles.body, { padding: spacing.md, gap: spacing.xxs }]}>
              <Text
                numberOfLines={2}
                style={[typography.label, { color: colors.heading }]}
                maxFontSizeMultiplier={1.6}
              >
                {group.name}
              </Text>
              {description !== '' ? (
                <Text
                  numberOfLines={2}
                  style={[typography.caption, { color: colors.text }]}
                  maxFontSizeMultiplier={1.6}
                >
                  {description}
                </Text>
              ) : null}
              {/* The facts sit at the card's foot, so tiles in a row line up whatever the text. */}
              <View style={[styles.facts, { paddingTop: spacing.sm, gap: spacing.xxs }]}>
                <View style={[styles.fact, { gap: spacing.xs }]}>
                  <SymbolView
                    name={{ ios: 'person.2.fill', android: 'group' }}
                    size={14}
                    tintColor={colors.textMuted}
                  />
                  <Text
                    style={[typography.caption, { color: colors.textMuted }]}
                    maxFontSizeMultiplier={1.6}
                  >
                    {memberCountLabel(group.memberCount)}
                  </Text>
                </View>
                {standing ? (
                  <Text
                    testID={`${testID}-joined`}
                    style={[typography.caption, styles.standing, { color: colors.link }]}
                    maxFontSizeMultiplier={1.6}
                  >
                    {standing}
                  </Text>
                ) : null}
              </View>
            </View>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** The tile's picture, or the group's first letter on a brand-blue panel; a lock if it asks. */
function TileMedia({ group, testID }: { group: Group; testID: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={styles.media}>
      <View
        testID={`${testID}-picture`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          StyleSheet.absoluteFill,
          styles.panel,
          {
            backgroundColor: colors.brandPanel,
            backgroundImage: `linear-gradient(${panelAngle(group.id)}deg, ${colors.brandPanel} 0%, ${colors.scrim} 100%)`,
          },
        ]}
      >
        <Text
          style={[typography.display, styles.initial, { color: withAlpha(colors.onScrim, 0.92) }]}
          maxFontSizeMultiplier={1}
        >
          {initialOf(group.name)}
        </Text>
        {group.imageUrl ? (
          <Image
            testID={`${testID}-picture-image`}
            source={{ uri: group.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
          />
        ) : null}
      </View>
      {group.hasPassword ? (
        <View
          testID={`${testID}-locked`}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.lock,
            {
              top: spacing.sm,
              right: spacing.sm,
              backgroundColor: withAlpha(colors.scrim, 0.72),
            },
          ]}
        >
          <SymbolView
            name={{ ios: 'lock.fill', android: 'lock' }}
            size={14}
            tintColor={colors.onScrim}
          />
        </View>
      ) : null}
    </View>
  );
}

/** A tile's shape while the groups load. */
export function GroupTileSkeleton({ width }: { width: number }) {
  const { colors, spacing, radii } = useTheme();
  const bar = { backgroundColor: colors.border, borderRadius: radii.sm, height: 10 };
  return (
    <View
      style={[
        styles.card,
        {
          width,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={[styles.media, { backgroundColor: withAlpha(colors.border, 0.6) }]} />
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <View style={[bar, { width: '80%', height: 14 }]} />
        <View style={[bar, { width: '55%' }]} />
        <View style={[bar, { width: '40%', marginTop: spacing.sm }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { flex: 1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  media: { width: '100%', aspectRatio: TILE_MEDIA_ASPECT, overflow: 'hidden' },
  panel: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 44, lineHeight: 52 },
  body: { flex: 1 },
  facts: { marginTop: 'auto' },
  fact: { flexDirection: 'row', alignItems: 'center' },
  standing: { flexShrink: 1 },
  lock: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
