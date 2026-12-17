import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { SwitchRow } from '@/components/form/SwitchRow';
import {
  useNotificationPrefs,
  useSaveNotificationPrefs,
  type NotificationPrefs,
} from '@/features/notifications/api/prefs';
import {
  askForNotificationPermission,
  notificationPermission,
  type NotificationPermission,
} from '@/features/notifications/lib/reminder';
import { clockTimeOf, clockTimeToday, formatClockTime, type ClockTime } from '@/lib/dates';
import { isOfflineError, notificationPrefsErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Profile → Notifications (R9; task 5.3). The daily reminder (on/off and its time) and group
 * activity (new messages, new questions). Each change saves at once. Turning the reminder on is
 * where the app asks for permission (R9: in context, never at launch). Per-group mute lives in
 * each group's Group info.
 */
export function NotificationsScreen() {
  const { colors, spacing, typography } = useTheme();
  const prefs = useNotificationPrefs();
  const permission = usePermission();

  return (
    <SafeAreaView
      testID="notifications-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Notifications
          </Text>
          <Text style={[typography.body, { color: colors.textMuted }]}>
            Choose what Grow365 lets you know about.
          </Text>
        </View>

        {prefs.data ? (
          <Settings prefs={prefs.data} permission={permission.state} onAsked={permission.set} />
        ) : prefs.isError ? (
          <View testID="notifications-error" style={{ gap: spacing.sm }}>
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {isOfflineError(prefs.error)
                ? 'You’re offline, so your notification settings can’t load. Connect, then try again.'
                : 'Your notification settings didn’t load.'}
            </Text>
            <Button
              testID="notifications-retry"
              label="Try again"
              variant="secondary"
              busy={prefs.isFetching}
              onPress={() => void prefs.refetch()}
            />
          </View>
        ) : (
          <ActivityIndicator
            testID="notifications-loading"
            accessibilityLabel="Loading your notification settings"
            color={colors.primary}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** The phone's notification permission, checked again whenever the app comes back to the front. */
function usePermission() {
  const [state, setState] = useState<NotificationPermission | null>(null);
  const check = useCallback(() => {
    void notificationPermission()
      .then(setState)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    check();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') check();
    });
    return () => subscription.remove();
  }, [check]);
  return { state, set: setState };
}

function Settings({
  prefs,
  permission,
  onAsked,
}: {
  prefs: NotificationPrefs;
  permission: NotificationPermission | null;
  onAsked: (permission: NotificationPermission) => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const save = useSaveNotificationPrefs();
  const [asking, setAsking] = useState(false);
  const blocked = permission === 'denied';

  const change = (patch: Partial<NotificationPrefs>) => save.mutate(patch);

  const setReminder = async (on: boolean) => {
    if (!on) return change({ reminderEnabled: false });
    setAsking(true);
    try {
      const answer = await askForNotificationPermission();
      onAsked(answer);
      if (answer === 'granted') change({ reminderEnabled: true });
    } finally {
      setAsking(false);
    }
  };

  return (
    <View style={{ gap: spacing.xl }}>
      {blocked ? <BlockedNotice /> : null}

      <Section title="Daily reminder">
        <SwitchRow
          testID="notifications-reminder"
          label="Daily reminder"
          description="A reminder to read the day’s study."
          value={prefs.reminderEnabled && !blocked}
          disabled={asking}
          onValueChange={(on) => void setReminder(on)}
        />
        {prefs.reminderEnabled && !blocked ? (
          <ReminderTime
            time={prefs.reminderTime}
            onChange={(reminderTime) => change({ reminderTime })}
          />
        ) : null}
      </Section>

      <Section
        title="Groups"
        footer="To quiet one group, open it and choose Group info, then Mute notifications."
      >
        <SwitchRow
          testID="notifications-group-messages"
          label="New messages"
          description="When someone posts a message in one of your groups."
          value={prefs.groupMessages}
          onValueChange={(groupMessages) => change({ groupMessages })}
        />
        <SwitchRow
          testID="notifications-group-questions"
          label="New questions"
          description="When someone asks a question in one of your groups."
          value={prefs.groupQuestions}
          onValueChange={(groupQuestions) => change({ groupQuestions })}
        />
        <SwitchRow
          testID="notifications-group-prayer"
          label="New prayer requests"
          description="When someone shares a prayer request in one of your groups."
          value={prefs.groupPrayer}
          onValueChange={(groupPrayer) => change({ groupPrayer })}
        />
        <SwitchRow
          testID="notifications-group-practice"
          label="“Did it”"
          description="When someone in one of your groups shares how they put a study into practice."
          value={prefs.groupPractice}
          onValueChange={(groupPractice) => change({ groupPractice })}
        />
      </Section>

      <Section title="Reports">
        <SwitchRow
          testID="notifications-report-updates"
          label="Report updates"
          description="When a moderator decides on something you reported. It doesn’t say what."
          value={prefs.reportUpdates}
          onValueChange={(reportUpdates) => change({ reportUpdates })}
        />
      </Section>

      {save.isError ? (
        <Text
          testID="notifications-save-error"
          accessibilityRole="alert"
          style={[typography.caption, { color: colors.textDanger }]}
        >
          {notificationPrefsErrorMessage(save.error)}
        </Text>
      ) : null}
    </View>
  );
}

function Section({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: string;
  children: ReactNode;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
        {title}
      </Text>
      <View
        style={[
          styles.card,
          {
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.xs,
            borderRadius: radii.md,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {children}
      </View>
      {footer ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

/**
 * The reminder's time. Android: a row that opens the system time dialog. iOS: the system's
 * compact time button sits in the row.
 */
function ReminderTime({
  time,
  onChange,
}: {
  time: ClockTime;
  onChange: (time: ClockTime) => void;
}) {
  const { colors, spacing, typography, minTouchTarget, statusBarStyle } = useTheme();
  const [picking, setPicking] = useState(false);
  const label = formatClockTime(time);
  const pickerProps = {
    value: clockTimeToday(time),
    mode: 'time' as const,
    themeVariant: statusBarStyle === 'light' ? ('dark' as const) : ('light' as const),
  };

  if (Platform.OS === 'ios') {
    return (
      <View style={[styles.timeRow, { minHeight: minTouchTarget, gap: spacing.md }]}>
        <Text style={[typography.label, styles.fill, { color: colors.text }]}>Time</Text>
        <DateTimePicker
          testID="notifications-reminder-time-picker"
          display="compact"
          // iOS tints the compact button; Android's dialog keeps its own Material colours,
          // because a brand-blue accent there left the selected hour dark on dark (emulator).
          accentColor={colors.primary}
          {...pickerProps}
          onValueChange={(_event, date) => onChange(clockTimeOf(date))}
        />
      </View>
    );
  }

  return (
    <>
      <Pressable
        testID="notifications-reminder-time"
        accessibilityRole="button"
        accessibilityLabel={`Reminder time: ${label}`}
        accessibilityHint="Opens a clock to change it"
        onPress={() => setPicking(true)}
        style={({ pressed }) => [
          styles.timeRow,
          {
            minHeight: minTouchTarget,
            gap: spacing.md,
            paddingVertical: spacing.sm,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text style={[typography.label, styles.fill, { color: colors.text }]}>Time</Text>
        <Text style={[typography.label, { color: colors.link }]}>{label}</Text>
      </Pressable>
      {picking ? (
        <DateTimePicker
          testID="notifications-reminder-time-picker"
          presentation="dialog"
          is24Hour={!/[ap]m/i.test(formatClockTime({ hour: 13, minute: 0 }))}
          positiveButton={{ label: 'Set time' }}
          negativeButton={{ label: 'Cancel' }}
          {...pickerProps}
          onValueChange={(_event, date) => {
            setPicking(false);
            onChange(clockTimeOf(date));
          }}
          onDismiss={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}

/** Notifications are off for the app in the phone's settings: only the phone can change that. */
function BlockedNotice() {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      testID="notifications-blocked"
      accessibilityLiveRegion="polite"
      style={{
        gap: spacing.md,
        padding: spacing.lg,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: StyleSheet.hairlineWidth,
      }}
    >
      <Text style={[typography.body, { color: colors.text }]}>
        Notifications are turned off for Grow365 on this phone. Turn them on in your phone’s
        settings to get reminders and group updates.
      </Text>
      <Button
        testID="notifications-open-settings"
        label="Open phone settings"
        variant="secondary"
        onPress={() => void Linking.openSettings()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth },
  timeRow: { flexDirection: 'row', alignItems: 'center' },
});
