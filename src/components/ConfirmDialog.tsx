import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { Button } from '@/components/form/Button';
import type { RowIcon } from '@/components/InfoList';
import { IconBadge, SheetActions } from '@/components/Sheet';
import { useTheme, withAlpha } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/** A question the app asks before doing something (deleting, blocking, removing…). */
export type ConfirmRequest = {
  title: string;
  message?: string;
  /** The action's name, the same verb as the button that opened the dialog ("Delete"). */
  confirmLabel: string;
  /** For actions that remove or hide things: a red button and badge. */
  destructive?: boolean;
  /** The badge's symbol; defaults to a warning sign for destructive actions. */
  icon?: RowIcon;
  /** `null` for a notice with one button (OK) and nothing to cancel. */
  cancelLabel?: string | null;
  onConfirm?: () => void;
  /** Runs when the person cancels: the button, Back or a tap outside. */
  onCancel?: () => void;
};

const WARNING: RowIcon = { ios: 'exclamationmark.triangle', android: 'warning' };
const QUESTION: RowIcon = { ios: 'questionmark.circle', android: 'help' };

/**
 * The app's own confirmation dialog (UI refresh, 2026-12-10), in place of the platform alert:
 * the theme's colours and type, a badge saying what kind of action it is, and the buttons stacked
 * full width with the action first. Render `dialog` anywhere in the screen and call `confirm`.
 * Back (Android) and tapping outside cancel.
 */
export function useConfirm(): { confirm: (request: ConfirmRequest) => void; dialog: ReactElement } {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const confirm = useCallback((next: ConfirmRequest) => setRequest(next), []);
  // Out of the layout flow, so wherever it's rendered it never adds a gap or moves anything.
  const dialog = useMemo(
    () => (
      <View pointerEvents="box-none" style={styles.anchor}>
        <ConfirmDialog request={request} onClose={() => setRequest(null)} />
      </View>
    ),
    [request],
  );
  return { confirm, dialog };
}

export function ConfirmDialog({
  request,
  onClose,
}: {
  request: ConfirmRequest | null;
  onClose: () => void;
}) {
  const { colors, spacing, radii, typography, scheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const cancelLabel = request?.cancelLabel === undefined ? 'Cancel' : request.cancelLabel;
  const answer = (confirmed: boolean) => {
    const action = confirmed ? request?.onConfirm : request?.onCancel;
    onClose();
    action?.();
  };

  return (
    <Modal
      visible={request !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => answer(false)}
    >
      <View style={[styles.fill, styles.center, { padding: spacing.xl }]}>
        {/* The scrim: the page stays faintly visible behind, so it's clear nothing has moved. */}
        <Pressable
          testID="confirm-dialog-scrim"
          accessible={false}
          importantForAccessibility="no"
          onPress={() => answer(false)}
          style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.scrim, 0.55) }]}
        />
        {request ? (
          <Animated.View
            testID="confirm-dialog"
            accessibilityViewIsModal
            style={[
              styles.card,
              {
                backgroundColor: colors.background,
                borderColor: scheme === 'dark' ? withAlpha(colors.onScrim, 0.14) : colors.border,
                borderRadius: radii.xl + spacing.xs,
                padding: spacing.xl,
                paddingTop: spacing.xl + spacing.xs,
                gap: spacing.lg,
                boxShadow: `0px 18px 48px ${withAlpha(colors.scrim, scheme === 'dark' ? 0.6 : 0.28)}`,
                animationName: reduceMotion ? FADE_IN : SETTLE_IN,
                animationDuration: 220,
                animationTimingFunction: EASE_OUT,
              },
            ]}
          >
            <View style={[styles.center, { gap: spacing.md }]}>
              <IconBadge
                icon={request.icon ?? (request.destructive ? WARNING : QUESTION)}
                tone={request.destructive ? 'danger' : 'default'}
                size={56}
              />
              <View style={{ gap: spacing.sm }}>
                <Text
                  accessibilityRole="header"
                  style={[typography.title, styles.centered, { color: colors.heading }]}
                >
                  {request.title}
                </Text>
                {request.message ? (
                  <Text style={[typography.body, styles.centered, { color: colors.textMuted }]}>
                    {request.message}
                  </Text>
                ) : null}
              </View>
            </View>
            <SheetActions>
              <Button
                testID="confirm-dialog-confirm"
                label={request.confirmLabel}
                variant={request.destructive ? 'danger' : 'primary'}
                block
                onPress={() => answer(true)}
              />
              {cancelLabel !== null ? (
                <Button
                  testID="confirm-dialog-cancel"
                  label={cancelLabel}
                  variant="secondary"
                  block
                  onPress={() => answer(false)}
                />
              ) : null}
            </SheetActions>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const SETTLE_IN = {
  from: { opacity: 0, transform: [{ scale: 0.96 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
};
const FADE_IN = { from: { opacity: 0 }, to: { opacity: 1 } };

const styles = StyleSheet.create({
  anchor: { position: 'absolute', width: 0, height: 0 },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '100%',
    maxWidth: 420,
    borderWidth: StyleSheet.hairlineWidth,
  },
  centered: { textAlign: 'center' },
});
