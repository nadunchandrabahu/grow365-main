import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Button } from '@/components/form/Button';
import { useNotificationPrefs, useSaveNotificationPrefs } from '@/features/notifications/api/prefs';
import {
  useCloseReminderOffer,
  useReminderOffer,
} from '@/features/notifications/api/reminderOffer';
import { askForNotificationPermission } from '@/features/notifications/lib/reminder';
import { formatClockTime } from '@/lib/dates';
import { useTheme } from '@/theme';

// A rare, once-only card: a short fade in and out (none with Reduce Motion).
const ENTERING = FadeIn.duration(200).reduceMotion(ReduceMotion.System);
const EXITING = FadeOut.duration(150).reduceMotion(ReduceMotion.System);

/**
 * Home's one-time offer of the daily reminder (R9; task 5.3), after the person's first finished
 * study: the second place the app may ask for notification permission (the first is turning the
 * reminder on in Profile → Notifications). Never shown at first launch, never twice.
 */
export function ReminderOffer() {
  const { colors, spacing, radii, typography } = useTheme();
  const offer = useReminderOffer();
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const close = useCloseReminderOffer();
  const [asking, setAsking] = useState(false);

  if (offer.data !== 'due' || !prefs.data || prefs.data.reminderEnabled) return null;
  const time = formatClockTime(prefs.data.reminderTime);

  const turnOn = async () => {
    setAsking(true);
    try {
      if ((await askForNotificationPermission()) === 'granted') {
        save.mutate({ reminderEnabled: true });
      }
    } finally {
      setAsking(false);
      close();
    }
  };

  return (
    <Animated.View
      testID="reminder-offer"
      entering={ENTERING}
      exiting={EXITING}
      style={[
        styles.card,
        {
          marginHorizontal: spacing.xl,
          marginTop: spacing.md,
          padding: spacing.lg,
          gap: spacing.md,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
          Read every day?
        </Text>
        <Text style={[typography.body, { color: colors.text }]}>
          Get a reminder at {time} each day. You can change the time in Profile, under
          Notifications.
        </Text>
      </View>
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="reminder-offer-accept"
          label="Turn on reminder"
          busy={asking}
          onPress={() => void turnOn()}
        />
        <Button
          testID="reminder-offer-dismiss"
          label="Not now"
          variant="secondary"
          disabled={asking}
          onPress={close}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
