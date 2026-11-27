import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme';

type Props = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testID: string;
  error?: string;
};

/** A checkbox row with its label (task 1.3). The whole row is the touch target. */
export function Checkbox({ label, checked, onChange, testID, error }: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        accessibilityHint={error}
        onPress={() => onChange(!checked)}
        style={[styles.row, { minHeight: minTouchTarget, gap: spacing.md }]}
      >
        <View
          style={[
            styles.box,
            {
              borderRadius: radii.sm,
              borderColor: error ? colors.textDanger : checked ? colors.primary : colors.outline,
              backgroundColor: checked ? colors.primary : colors.surface,
            },
          ]}
        >
          {checked ? <Text style={[typography.label, { color: colors.onPrimary }]}>✓</Text> : null}
        </View>
        <Text style={[typography.body, styles.label, { color: colors.text }]}>{label}</Text>
      </Pressable>
      {error ? (
        <Text
          testID={`${testID}-error`}
          accessibilityLiveRegion="polite"
          style={[typography.caption, { color: colors.textDanger }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // The visible box; the row around it is the 48-point touch target.
  box: {
    width: 26,
    height: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
  },
});
