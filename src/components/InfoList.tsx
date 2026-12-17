import { Icon, type IconProps } from '@/components/Icon';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLargeText, useTheme } from '@/theme';

/** An SF Symbol on iOS and a Material Symbol on Android (expo-symbols). */
export type RowIcon = Extract<IconProps['name'], { ios?: unknown }>;

export const ICONS = {
  picture: { ios: 'photo', android: 'image' },
  removePicture: { ios: 'trash', android: 'delete' },
  edit: { ios: 'pencil', android: 'edit' },
  lock: { ios: 'lock', android: 'lock' },
  leave: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  report: { ios: 'flag', android: 'flag' },
  deleteGroup: { ios: 'trash', android: 'delete_forever' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  study: { ios: 'book', android: 'menu_book' },
  invite: { ios: 'qrcode', android: 'qr_code_2' },
  scan: { ios: 'qrcode.viewfinder', android: 'qr_code_scanner' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  openGroup: { ios: 'person.badge.plus', android: 'person_add' },
  external: { ios: 'arrow.up.right', android: 'open_in_new' },
} as const satisfies Record<string, RowIcon>;

/** Width of a row's icon column, so the dividers start where the text does. */
const ICON_SIZE = 20;

/**
 * A card of rows with hairline dividers between them, like a phone's settings (Group info,
 * 2026-12-02; Profile, 2026-12-03). Falsy children are skipped, so rows can be conditional.
 */
export function InfoCard({
  children,
  testID,
  dividerInset,
}: {
  children: ReactNode;
  testID?: string;
  /** Where the dividers start; defaults to where an InfoRow's label starts. */
  dividerInset?: number;
}) {
  const { colors, spacing, radii } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { borderRadius: radii.lg, backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? (
            <View
              style={[
                styles.divider,
                {
                  marginLeft: dividerInset ?? spacing.lg + ICON_SIZE + spacing.md,
                  backgroundColor: colors.border,
                },
              ]}
            />
          ) : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/**
 * One row in an InfoCard: an icon, a label, an optional value on the right, and a chevron when it
 * opens something. The whole row is the touch target (at least 48 pt) and one button for screen
 * readers. Pressing tints the row (list rows don't scale). `danger` rows are for leaving and
 * deleting. At large text sizes the value goes under the label, as iOS Settings does, so the label
 * isn't squeezed to "Notifica / tions" (task 6.3).
 */
export function InfoRow({
  testID,
  icon,
  label,
  value,
  onPress,
  tone = 'default',
  chevron = true,
  external = false,
  busy = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  trailing,
}: {
  testID: string;
  icon: RowIcon;
  label: string;
  value?: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  chevron?: boolean;
  /** Opens a page in the browser: an outward arrow instead of the chevron. */
  external?: boolean;
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'link';
  /** Something small before the chevron, such as a count (6.1ab); decorative. */
  trailing?: ReactNode;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const ink = tone === 'danger' ? colors.textDanger : colors.text;
  const iconTint = tone === 'danger' ? colors.textDanger : colors.icon;
  const inactive = disabled || busy;
  const stacked = useLargeText();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? (value ? `${label}, ${value}` : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: minTouchTarget + spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
          gap: spacing.md,
          backgroundColor: pressed ? colors.background : 'transparent',
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.icon}
      >
        <Icon name={icon} size={ICON_SIZE} tintColor={iconTint} />
      </View>
      <View
        testID={`${testID}-text`}
        style={[styles.text, stacked ? styles.stacked : [styles.inline, { gap: spacing.md }]]}
      >
        <Text style={[typography.body, !stacked && styles.label, { color: ink }]}>{label}</Text>
        {value ? (
          <Text
            numberOfLines={stacked ? 2 : 1}
            style={[
              typography.caption,
              stacked ? styles.valueBelow : styles.value,
              { color: colors.textMuted },
            ]}
          >
            {value}
          </Text>
        ) : null}
      </View>
      {trailing}
      {busy ? (
        <ActivityIndicator color={colors.primary} />
      ) : external ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name={ICONS.external} size={16} tintColor={colors.textMuted} />
        </View>
      ) : chevron ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name={ICONS.chevron} size={16} tintColor={colors.textMuted} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** A section's heading, with an optional count after it ("Members 3"). */
export function SectionHeading({ title, count }: { title: string; count?: number }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={[styles.heading, { gap: spacing.sm, paddingHorizontal: spacing.xs }]}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
        {title}
      </Text>
      {count !== undefined ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[typography.label, { color: colors.textMuted }]}
        >
          {count}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: ICON_SIZE, alignItems: 'center' },
  text: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'center' },
  stacked: { flexDirection: 'column' },
  label: { flex: 1 },
  value: { flexShrink: 1, maxWidth: '45%', textAlign: 'right' },
  valueBelow: { textAlign: 'left' },
  heading: { flexDirection: 'row', alignItems: 'baseline' },
});
