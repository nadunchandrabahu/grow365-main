import { Icon } from '@/components/Icon';
import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme, withAlpha } from '@/theme';

const EYE = { ios: 'eye', android: 'visibility' } as const;
const EYE_SLASH = { ios: 'eye.slash', android: 'visibility_off' } as const;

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
  /**
   * The field can be left empty (2026-12-15): its placeholder says so inside the box and goes the
   * moment the box is focused, and screen readers hear "(optional)" after the label.
   */
  optional?: boolean;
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
  optional = false,
  ref,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const { colors, spacing, radii, typography, minTouchTarget, scheme } = useTheme();
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);
  const describedBy = error ?? hint;
  const edge = error ? colors.textDanger : focused ? colors.primary : colors.outline;
  // The focus ring sits outside the field (a spread shadow), so focusing never shifts the layout.
  const ring =
    focused && editable
      ? `0px 0px 0px 3px ${withAlpha(error ? colors.textDanger : colors.primary, scheme === 'dark' ? 0.3 : 0.16)}`
      : undefined;

  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.label, { color: colors.text }]}>{label}</Text>
      <View
        style={[
          styles.row,
          {
            minHeight: minTouchTarget + spacing.xs,
            borderRadius: radii.lg - spacing.xxs,
            borderColor: edge,
            backgroundColor: colors.surface,
            opacity: editable ? 1 : 0.7,
            boxShadow: ring,
          },
        ]}
      >
        <TextInput
          ref={ref}
          testID={testID}
          accessibilityLabel={optional ? `${label} (optional)` : label}
          accessibilityHint={describedBy}
          aria-invalid={error !== undefined}
          editable={editable}
          secureTextEntry={password && !revealed}
          autoCapitalize={password ? 'none' : inputProps.autoCapitalize}
          autoCorrect={password ? false : inputProps.autoCorrect}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          {...inputProps}
          placeholder={optional && focused ? undefined : inputProps.placeholder}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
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
            <Icon
              name={revealed ? EYE_SLASH : EYE}
              size={20}
              tintColor={focused ? colors.icon : colors.textMuted}
            />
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
