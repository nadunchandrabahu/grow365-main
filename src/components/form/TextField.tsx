import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme';

export type TextFieldProps = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  label: string;
  testID: string;
  /** Shown under the field when there's no error, and read out as the field's hint. */
  hint?: string;
  error?: string;
  /** Adds a Show/Hide password button and hides the text by default. */
  password?: boolean;
  /** For long writing (group posts, task 4.3): the field starts this tall and grows. */
  minHeight?: number;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

/**
 * A labelled text field with hint and error text (task 1.3). The visible label is also the
 * accessibility label, so tests and screen readers find the field by the same words.
 */
export function TextField({
  label,
  testID,
  hint,
  error,
  password = false,
  editable = true,
  minHeight,
  ref,
  ...inputProps
}: TextFieldProps) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const [revealed, setRevealed] = useState(false);
  const describedBy = error ?? hint;

  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.label, { color: colors.text }]}>{label}</Text>
      <View
        style={[
          styles.row,
          {
            minHeight: minTouchTarget,
            borderRadius: radii.md,
            borderColor: error ? colors.textDanger : colors.outline,
            backgroundColor: colors.surface,
            opacity: editable ? 1 : 0.7,
          },
        ]}
      >
        <TextInput
          ref={ref}
          testID={testID}
          accessibilityLabel={label}
          accessibilityHint={describedBy}
          aria-invalid={error !== undefined}
          editable={editable}
          secureTextEntry={password && !revealed}
          autoCapitalize={password ? 'none' : inputProps.autoCapitalize}
          autoCorrect={password ? false : inputProps.autoCorrect}
          placeholderTextColor={colors.textMuted}
          {...inputProps}
          style={[
            styles.input,
            typography.body,
            { color: colors.text, paddingHorizontal: spacing.md },
            minHeight !== undefined && {
              minHeight,
              paddingVertical: spacing.sm,
              textAlignVertical: 'top',
            },
          ]}
        />
        {password ? (
          <Pressable
            testID={`${testID}-toggle`}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((value) => !value)}
            hitSlop={spacing.xs}
            style={[
              styles.toggle,
              {
                minHeight: minTouchTarget,
                minWidth: minTouchTarget,
                paddingHorizontal: spacing.md,
              },
            ]}
          >
            <Text style={[typography.label, { color: colors.link }]}>
              {revealed ? 'Hide' : 'Show'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text
          testID={`${testID}-error`}
          accessibilityLiveRegion="polite"
          style={[typography.caption, { color: colors.textDanger }]}
        >
          {error}
        </Text>
      ) : hint ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  input: {
    flex: 1,
    alignSelf: 'stretch',
  },
  toggle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
