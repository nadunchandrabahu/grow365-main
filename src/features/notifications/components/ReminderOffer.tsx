import { useState } from 'react';
import { Button } from '@/components/form/Button';
import { OfferCard } from '@/components/OfferCard';
import { useNotificationPrefs, useSaveNotificationPrefs } from '@/features/notifications/api/prefs';
import {
  useCloseReminderOffer,
  useReminderOffer,
} from '@/features/notifications/api/reminderOffer';
import { askForNotificationPermission } from '@/features/notifications/lib/reminder';
import { formatClockTime } from '@/lib/dates';
import { useTheme } from '@/theme';

const REMINDER_ICON = { ios: 'bell.badge', android: 'notifications_active' } as const;

/**
 * Home's one-time offer of the daily reminder (R9; task 5.3), after the person's first finished
 * study: the second place the app may ask for notification permission (the first is turning the
 * reminder on in Profile → Notifications). Never shown at first launch, never twice.
 */
export function ReminderOffer() {
  const { spacing } = useTheme();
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
    <OfferCard
      testID="reminder-offer"
      style={{ marginHorizontal: spacing.xl, marginTop: spacing.md }}
      icon={REMINDER_ICON}
      title="Read every day?"
      body={`Get a reminder at ${time} each day. You can change the time in Profile, under Notifications.`}
    >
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
    </OfferCard>
  );
}
