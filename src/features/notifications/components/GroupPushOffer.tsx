import { useEffect, useState } from 'react';
import { Button } from '@/components/form/Button';
import { OfferCard } from '@/components/OfferCard';
import {
  useCloseGroupPushOffer,
  useGroupPushOffer,
  useMarkGroupPushOfferDue,
} from '@/features/notifications/api/reminderOffer';
import {
  askForNotificationPermission,
  notificationPermission,
  type NotificationPermission,
} from '@/features/notifications/lib/reminder';

const PUSH_ICON = { ios: 'bubble.left.and.bubble.right', android: 'forum' } as const;

/**
 * The group's one-time offer of push notifications (R9; task 5.4, decided with the human
 * 2026-12-01): the first time someone is in a group (they've just joined or started it), it asks
 * whether they'd like to hear about new posts. It's the third place the app may ask for
 * notification permission, and only shows while the phone hasn't been asked yet.
 */
export function GroupPushOffer() {
  const offer = useGroupPushOffer();
  const markDue = useMarkGroupPushOfferDue();
  const close = useCloseGroupPushOffer();
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    void notificationPermission()
      .then(setPermission)
      .catch(() => undefined);
  }, []);

  // Being in a group for the first time is the moment (R9).
  useEffect(() => {
    if (offer.isSuccess && offer.data === null) markDue();
  }, [markDue, offer.data, offer.isSuccess]);

  // Already allowed (for the reminder) or refused for good: nothing to offer, ever.
  useEffect(() => {
    if (offer.data === 'due' && (permission === 'granted' || permission === 'denied')) close();
  }, [close, offer.data, permission]);

  if (offer.data !== 'due' || permission !== 'undetermined') return null;

  const turnOn = async () => {
    setAsking(true);
    try {
      await askForNotificationPermission();
    } finally {
      setAsking(false);
      close();
    }
  };

  return (
    <OfferCard
      testID="group-push-offer"
      icon={PUSH_ICON}
      title="Hear about new posts?"
      body="Get a notification when someone in your groups posts a message or asks a question. You can change this in Profile, under Notifications."
    >
      <Button
        testID="group-push-offer-accept"
        label="Turn on notifications"
        busy={asking}
        onPress={() => void turnOn()}
      />
      <Button
        testID="group-push-offer-dismiss"
        label="Not now"
        variant="secondary"
        disabled={asking}
        onPress={close}
      />
    </OfferCard>
  );
}
