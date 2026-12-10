import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RowIcon } from '@/components/InfoList';
import { useTheme, withAlpha } from '@/theme';

/**
 * The top corners of the app's form sheets, on both platforms (set in the (app) layout's sheet
 * options). Sheet content rounds its own corners to match, so its background never squares them.
 */
export const SHEET_CORNER_RADIUS = 28;

/** Size of the round badge that names what a sheet or dialog is about. */
export const BADGE_SIZE = 48;

export type Tone = 'default' | 'danger';

/**
 * The frame every form sheet shares (UI refresh, 2026-12-10): rounded top corners, a grabber on
 * Android (iOS draws its own), and roomy padding that clears the home indicator. Sheets size to
 * their content (`fitToContents`), so this never grows to fill the screen.
 */
export function SheetFrame({
  testID,
  children,
  loading = false,
  loadingLabel = 'Loading',
}: {
  testID: string;
  children?: ReactNode;
  /**
   * Shows a spinner instead of the children. Loading and loaded are the same frame (the same
   * view stays mounted), so the sheet only changes height when its content arrives.
   */
  loading?: boolean;
  loadingLabel?: string;
}) {
  const { colors, spacing, radii } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      style={[
        styles.frame,
        {
          backgroundColor: colors.background,
          borderTopLeftRadius: SHEET_CORNER_RADIUS,
          borderTopRightRadius: SHEET_CORNER_RADIUS,
          paddingHorizontal: spacing.xl,
          paddingTop: Platform.OS === 'android' ? spacing.md : spacing.xl,
          paddingBottom: spacing.xl + Math.min(insets.bottom, spacing.xl),
          gap: spacing.lg,
        },
        loading && styles.centered,
      ]}
    >
      {Platform.OS === 'android' ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.grabber,
            {
              borderRadius: radii.pill,
              backgroundColor: withAlpha(colors.textMuted, 0.35),
            },
          ]}
        />
      ) : null}
      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator accessibilityLabel={loadingLabel} color={colors.primary} />
        </View>
      ) : (
        children
      )}
    </View>
  );
}

/** A round, softly tinted badge holding a symbol: what a sheet or dialog is about. */
export function IconBadge({
  icon,
  tone = 'default',
  size = BADGE_SIZE,
}: {
  icon: RowIcon;
  tone?: Tone;
  size?: number;
}) {
  const { colors, scheme } = useTheme();
  const ink = tone === 'danger' ? colors.textDanger : colors.icon;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: withAlpha(ink, scheme === 'dark' ? 0.18 : 0.1),
          borderColor: withAlpha(ink, scheme === 'dark' ? 0.3 : 0.16),
        },
      ]}
    >
      <SymbolView name={icon} size={Math.round(size * 0.46)} tintColor={ink} weight="medium" />
    </View>
  );
}

/**
 * A sheet's heading: an optional badge, the title (announced as a header) and a line or two
 * under it saying what happens here.
 */
export function SheetHeader({
  title,
  description,
  icon,
  tone = 'default',
  eyebrow,
  accessory,
}: {
  title: string;
  description?: string;
  icon?: RowIcon;
  tone?: Tone;
  /** A short line above the title in the accent text colour (a study's day). */
  eyebrow?: string;
  /** Shown beside the title instead of a badge, e.g. a member's photo. */
  accessory?: ReactNode;
}) {
  const { colors, spacing, typography } = useTheme();
  const words = (
    <View style={[accessory ? styles.fill : null, { gap: spacing.xs }]}>
      {eyebrow ? (
        <Text style={[typography.label, { color: colors.textAccent }]}>{eyebrow}</Text>
      ) : null}
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {title}
      </Text>
      {description ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{description}</Text>
      ) : null}
    </View>
  );
  // A photo sits beside the words, like a contact card; a symbol badge sits above them.
  if (accessory) {
    return (
      <View style={[styles.row, { gap: spacing.md }]}>
        {accessory}
        {words}
      </View>
    );
  }
  return (
    <View style={{ gap: spacing.md }}>
      {icon ? <IconBadge icon={icon} tone={tone} /> : null}
      {words}
    </View>
  );
}

/** A sheet's or dialog's buttons, stacked full width, the main action first. */
export function SheetActions({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return <View style={[styles.actions, { gap: spacing.sm }]}>{children}</View>;
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
  centered: {
    alignItems: 'center',
  },
  loading: {
    minHeight: 120,
    justifyContent: 'center',
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
  },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  actions: {
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fill: {
    flex: 1,
  },
});
