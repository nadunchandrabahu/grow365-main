import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '@/theme';

type Props = {
  label: string;
  testID: string;
  onPress: () => void;
  /**
   * `primary` filled, `secondary` outlined, `link` text only (announced as a link), `danger`
   * filled red for the one irreversible action (Delete my account).
   */
  variant?: 'primary' | 'secondary' | 'link' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  /** Read instead of `label`, e.g. to include a countdown. */
  accessibilityLabel?: string;
};

/** The app's button (task 1.3). Touch target at least 48×48; busy shows a spinner. */
export function Button({
  label,
  testID,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
  accessibilityLabel,
}: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const inactive = disabled || busy;
  const textColor =
    variant === 'primary'
      ? colors.onPrimary
      : variant === 'danger'
        ? colors.onDanger
        : variant === 'link'
          ? colors.link
          : colors.text;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={variant === 'link' ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: minTouchTarget,
          minWidth: minTouchTarget,
          paddingHorizontal: spacing.lg,
          borderRadius: radii.pill,
          opacity: pressed ? 0.8 : disabled ? 0.55 : 1,
        },
        variant === 'primary' && { backgroundColor: colors.primary },
        variant === 'danger' && { backgroundColor: colors.danger },
        variant === 'secondary' && {
          borderWidth: 1,
          borderColor: colors.outline,
          backgroundColor: colors.surface,
        },
        variant === 'link' && { paddingHorizontal: spacing.sm },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[typography.label, styles.centered, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centered: {
    textAlign: 'center',
  },
});
