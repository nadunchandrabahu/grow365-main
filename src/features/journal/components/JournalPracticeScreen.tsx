import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { Icon } from '@/components/Icon';
import { useJournalPractice, type JournalItem } from '@/features/journal/api/journal';
import { useDeletePractice, usePracticeCount } from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { deviceTimeZone, entryDay, now, practiceStudyLabel } from '@/lib/dates';
import { isOfflineError, journalErrorMessage } from '@/lib/errors';
import { specialName } from '@/lib/specials';
import { useTheme } from '@/theme';

const numberFormat = new Intl.NumberFormat('en');

/** "You’ve put 12 studies into practice." for the foot of the page; null while it's unknown. */
export function practiceTotalLine(count: number | undefined): string | null {
  if (count === undefined || count < 1) return null;
  return count === 1
    ? 'This is the first study you’ve put into practice.'
    : `You’ve put ${numberFormat.format(count)} studies into practice.`;
}

/**
 * One "I did it" in the journal (6.1o, R13): the bolt on its orange pill, the day, the study it was
 * about (opens it), the person's words, and where it's showing: the groups it was shared with
 * (each opens the group), or "Just for you". Delete takes it off the count, out of every group and
 * out of the journal, after a confirmation. Notes on an "I did it" aren't edited here: a group's
 * copy can be edited for 15 minutes, as any post (R6), and that changes it here too.
 */
export function JournalPracticeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const practiceId = typeof id === 'string' ? id : '';
  const practice = useJournalPractice(practiceId);
  const { colors, spacing, typography } = useTheme();

  if (practice.data) return <PracticePage item={practice.data} />;
  return (
    <SafeAreaView
      testID="journal-practice-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
    >
      {practice.isPending ? (
        <ActivityIndicator accessibilityLabel="Loading" color={colors.primary} />
      ) : (
        <View style={[styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
          <Text
            accessibilityRole="alert"
            style={[typography.body, styles.centeredText, { color: colors.text }]}
          >
            {practice.data === null
              ? 'This “Did it” no longer exists.'
              : isOfflineError(practice.error)
                ? 'You’re offline. Connect to the internet to see this.'
                : 'We couldn’t load this.'}
          </Text>
          {practice.isError ? (
            <Button
              testID="journal-practice-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void practice.refetch()}
            />
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

function PracticePage({ item }: { item: JournalItem }) {
  const { colors, radii, spacing, typography } = useTheme();
  const router = useRouter();
  const remove = useDeletePractice();
  const count = usePracticeCount();
  const { confirm, dialog } = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const day = entryDay(new Date(item.createdAt), deviceTimeZone());
  const total = practiceTotalLine(count.data);
  const shared = item.groups.length > 0;

  const onDelete = () =>
    confirm({
      title: 'Delete this “Did it”?',
      message: shared
        ? 'It comes off your count and out of the groups you shared it with. This can’t be undone.'
        : 'It comes off your count. This can’t be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      icon: TRASH_ICON,
      onConfirm: () => {
        setError(null);
        remove.mutate(item.id, {
          onSuccess: () => router.back(),
          onError: (e) => setError(journalErrorMessage(e)),
        });
      },
    });

  return (
    <SafeAreaView
      testID="journal-practice-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {dialog}
      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.md, gap: spacing.xl }}
      >
        <View style={{ gap: spacing.md }}>
          <View
            style={[
              styles.badge,
              {
                borderRadius: radii.pill,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                backgroundColor: colors.accent,
              },
            ]}
          >
            <PracticeMark size={20} color={colors.onAccent} />
          </View>
          <View style={{ gap: spacing.xs }}>
            <Text style={[typography.label, { color: colors.textMuted }]}>{day.full}</Text>
            <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
              You put it into practice
            </Text>
          </View>
        </View>

        {item.study ? <StudyLink item={item} /> : null}

        {/* The note is optional (2026-12-15): with no words there's no quote. */}
        {item.body.trim() ? (
          <View
            style={[styles.quote, { paddingLeft: spacing.lg, borderLeftColor: colors.accent }]}
            accessible
            accessibilityLabel={`What you did: ${item.body}`}
          >
            <Text
              testID="journal-practice-note"
              style={[typography.heading, { color: colors.text }]}
            >
              {item.body}
            </Text>
          </View>
        ) : null}

        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.label, { color: colors.text }]}>
            {shared ? 'Shared with' : 'Just for you'}
          </Text>
          {shared ? (
            <View style={[styles.chips, { gap: spacing.sm }]}>
              {item.groups.map((group, index) => (
                <GroupChip
                  key={group.id}
                  index={index}
                  name={group.name}
                  onPress={() =>
                    router.push({ pathname: '/groups/[id]', params: { id: group.id } })
                  }
                />
              ))}
            </View>
          ) : (
            <View style={[styles.privateRow, { gap: spacing.sm }]}>
              <Icon name={LOCK_ICON} size={16} tintColor={colors.icon} fallback={null} />
              <Text style={[typography.body, styles.fill, { color: colors.textMuted }]}>
                No group sees this one. It still counts.
              </Text>
            </View>
          )}
        </View>

        {total ? (
          <Text
            testID="journal-practice-total"
            style={[typography.caption, { color: colors.textMuted }]}
          >
            {total}
          </Text>
        ) : null}

        {error ? (
          <Text
            testID="journal-practice-error"
            accessibilityRole="alert"
            style={[typography.body, { color: colors.textDanger }]}
          >
            {error}
          </Text>
        ) : null}

        <View style={styles.start}>
          <Button
            testID="journal-practice-delete"
            variant="link"
            label="Delete this “Did it”"
            busy={remove.isPending}
            onPress={onDelete}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The study it was about, as a card that opens it. */
function StudyLink({ item }: { item: JournalItem }) {
  const { colors, radii, spacing, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  const study = item.study;
  if (!study) return null;
  // "Today’s study", "Yesterday’s study", "The study for 3 December": the day itself is above.
  const relative = study.date ? practiceStudyLabel(study.date, now(), deviceTimeZone()) : null;
  const eyebrow =
    study.specialLabel !== null
      ? specialName(study.specialLabel)
      : relative
        ? relative.charAt(0).toUpperCase() + relative.slice(1)
        : 'The study';
  const title = study.title ?? 'A study';
  return (
    <Pressable
      testID="journal-practice-study"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${eyebrow}`}
      accessibilityHint="Opens the study"
      onPress={() => router.push({ pathname: '/study/[id]', params: { id: study.id } })}
      style={({ pressed }) => [
        styles.studyCard,
        {
          minHeight: minTouchTarget,
          gap: spacing.md,
          padding: spacing.md,
          paddingLeft: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View style={[styles.fill, { gap: spacing.xxs }]}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{eyebrow}</Text>
        <Text numberOfLines={2} style={[typography.label, { color: colors.link }]}>
          {title}
        </Text>
      </View>
      <Icon name={CHEVRON_ICON} size={14} tintColor={colors.icon} fallback={null} />
    </Pressable>
  );
}

function GroupChip({ index, name, onPress }: { index: number; name: string; onPress: () => void }) {
  const { colors, radii, spacing, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={`journal-practice-group-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}`}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: minTouchTarget - spacing.sm,
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          borderRadius: radii.pill,
          borderColor: colors.outline,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name={GROUP_ICON} size={14} tintColor={colors.icon} fallback={null} />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
        style={[typography.label, styles.chipText, { color: colors.text }]}
      >
        {name}
      </Text>
    </Pressable>
  );
}

const TRASH_ICON = { ios: 'trash', android: 'delete' } as const;
const LOCK_ICON = { ios: 'lock.fill', android: 'lock' } as const;
const GROUP_ICON = { ios: 'person.2.fill', android: 'group' } as const;
const CHEVRON_ICON = { ios: 'chevron.right', android: 'chevron_right' } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  start: { alignSelf: 'flex-start' },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center' },
  quote: { borderLeftWidth: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    maxWidth: '100%',
  },
  chipText: { flexShrink: 1 },
  privateRow: { flexDirection: 'row', alignItems: 'center' },
  studyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
