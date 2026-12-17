import { zodResolver } from '@hookform/resolvers/zod';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { z } from 'zod';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { Icon } from '@/components/Icon';
import { SheetActions, SheetFrame } from '@/components/Sheet';
import { type MyGroup, useMyGroups } from '@/features/groups/api/groups';
import {
  PRACTICE_NOTE_MAX,
  practiceNoteSchema,
  type RecordedPractice,
  useRecordPractice,
} from '@/features/practice/api/practice';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { useStudy } from '@/features/reader/api/study';
import { formatStudyDate } from '@/lib/dates';
import { specialName } from '@/lib/specials';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { practiceErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const formSchema = z.object({ note: practiceNoteSchema });
type FormValues = z.input<typeof formSchema>;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const numberFormat = new Intl.NumberFormat('en');

/** "2 groups", "1 group". */
function groupsLabel(count: number): string {
  return `${count} ${count === 1 ? 'group' : 'groups'}`;
}

/** The count after sharing (every share counts, R13). */
export function practiceCountLine(count: number): string {
  return count === 1
    ? 'That’s your first time putting a study into practice.'
    : `That’s ${numberFormat.format(count)} times you’ve put a study into practice.`;
}

/**
 * "I did it" (task 6.1f, R13): opened from the reader's bar once the study's Practice section is
 * on screen. An optional note (2026-12-15) on how the person put it into practice, saved to their
 * journal (6.1o) and shared with the groups they choose as a post in each Discussion. No group is
 * chosen to start with (the human's decision, 2026-12-15); with none it's kept privately and still
 * counts. On success the mark lights up with the new count, with a way to see it in the journal.
 */
export function DidItSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const studyId = typeof id === 'string' ? id : '';
  const study = useStudy(studyId);
  const groups = useMyGroups();
  const record = useRecordPractice();
  const router = useRouter();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<{ result: RecordedPractice; shared: number } | null>(null);
  const { control, handleSubmit } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    mode: 'onTouched',
    defaultValues: { note: '' },
  });
  const note = useWatch({ control, name: 'note' });
  // 6.1ac: a note with words or links that aren't allowed is named here; Save stays off.
  const noteProblem = useContentCheck(note ?? '');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Lou's updates is read only (6.1l): no "I did it" is shared there.
  const myGroups = (groups.data ?? []).filter((group) => !group.everyone);
  const chosen = myGroups.filter((group) => ticked.has(group.id));
  const toggle = (groupId: string) =>
    setTicked((now) => {
      const next = new Set(now);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });

  const submit = handleSubmit(({ note: text }) => {
    if (!study.data || groups.isPending || noteProblem) return;
    const groupIds = chosen.map((group) => group.id);
    record.mutate(
      { studyId: study.data.id, note: text, groupIds },
      {
        onSuccess: (result) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setDone({ result, shared: groupIds.length });
        },
      },
    );
  });

  if (done) {
    const practiceId = done.result.practiceId;
    return (
      <Celebration
        count={done.result.count}
        shared={done.shared}
        onDone={close}
        onOpenJournal={() => {
          close();
          router.push({ pathname: '/journal/practice/[id]', params: { id: practiceId } });
        }}
      />
    );
  }
  if (!study.data) {
    return (
      <SheetFrame testID="did-it-sheet" loading={study.isPending} loadingLabel="Loading the study">
        <FormMessage testID="did-it-error" message="This study can’t be shared now." />
        <SheetActions>
          <Button testID="did-it-close" variant="secondary" label="Close" block onPress={close} />
        </SheetActions>
      </SheetFrame>
    );
  }

  const left = PRACTICE_NOTE_MAX - note.length;
  const busy = record.isPending;
  const sharing = chosen.length > 0;
  return (
    <SheetFrame testID="did-it-sheet">
      <Heading
        eyebrow={
          study.data.specialLabel !== null
            ? specialName(study.data.specialLabel)
            : formatStudyDate(study.data.date)
        }
        title="You did it!"
        description={`It’s saved to your journal. Add how you put “${study.data.title}” into practice, if you like.`}
      />
      <FormTextField
        control={control}
        name="note"
        label="How did you put this into practice?"
        testID="did-it-note"
        optional
        placeholder="Optional: a few words on how it went"
        hint={
          left < 200
            ? `${numberFormat.format(Math.max(left, 0))} characters left`
            : sharing
              ? 'You and the groups you choose will see this.'
              : 'Only you will see this, unless you share it below.'
        }
        multiline
        minHeight={96}
        maxLength={PRACTICE_NOTE_MAX}
        editable={!busy}
      />
      <ContentWarning testID="did-it-note-warning" problem={noteProblem} />
      <GroupPicker
        groups={myGroups}
        loading={groups.isPending}
        failed={groups.isError}
        onRetry={() => void groups.refetch()}
        ticked={ticked}
        onToggle={toggle}
        disabled={busy}
      />
      <FormMessage
        testID="did-it-error"
        message={record.isError ? practiceErrorMessage(record.error) : null}
      />
      <SheetActions>
        <Button
          testID="did-it-share"
          label={sharing ? `Save and share with ${groupsLabel(chosen.length)}` : 'Save to journal'}
          block
          busy={busy}
          disabled={groups.isPending || noteProblem !== null}
          onPress={() => void submit()}
        />
        <Button testID="did-it-cancel" variant="secondary" label="Cancel" block onPress={close} />
      </SheetActions>
    </SheetFrame>
  );
}

/** The sheet's heading: the mark in a warm badge, the study's day, the title and a line. */
function Heading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <MarkBadge />
      <View style={{ gap: spacing.xs }}>
        <Text style={[typography.label, { color: colors.textAccent }]}>{eyebrow}</Text>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          {title}
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>{description}</Text>
      </View>
    </View>
  );
}

/** The brand orange pill holding the mark: the same fill as the woken bar button. */
function MarkBadge({ celebrate = false }: { celebrate?: boolean }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      style={[
        styles.badge,
        {
          alignSelf: celebrate ? 'center' : 'flex-start',
          borderRadius: radii.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          backgroundColor: colors.accent,
        },
      ]}
    >
      <PracticeMark size={celebrate ? 28 : 20} color={colors.onAccent} celebrate={celebrate} />
    </View>
  );
}

/**
 * Which groups see it: every group the person is in, none chosen to start with (the human's
 * decision, 2026-12-15, 6.1o); a tap adds one. With no group, a line says it stays private and
 * still counts.
 */
function GroupPicker({
  groups,
  loading,
  failed,
  onRetry,
  ticked,
  onToggle,
  disabled,
}: {
  groups: MyGroup[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  ticked: ReadonlySet<string>;
  onToggle: (groupId: string) => void;
  disabled: boolean;
}) {
  const { colors, spacing, typography } = useTheme();
  if (loading) return null;
  if (failed) {
    return (
      <View style={{ gap: spacing.xs }}>
        <Text testID="did-it-groups-failed" style={[typography.body, { color: colors.textMuted }]}>
          Your groups didn’t load, so this would only be saved for you.
        </Text>
        <Button
          testID="did-it-groups-retry"
          variant="link"
          label="Load my groups"
          onPress={onRetry}
        />
      </View>
    );
  }
  if (groups.length === 0) {
    return (
      <Text testID="did-it-no-groups" style={[typography.body, { color: colors.textMuted }]}>
        You’re not in a group yet, so this stays with you. It still counts.
      </Text>
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ gap: spacing.xxs }}>
        <Text style={[typography.label, { color: colors.text }]}>Share with your groups</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          Optional. Tap a group to share it there too.
        </Text>
      </View>
      <View style={[styles.chips, { gap: spacing.sm }]}>
        {groups.map((group) => (
          <GroupChip
            key={group.id}
            group={group}
            chosen={ticked.has(group.id)}
            onPress={() => onToggle(group.id)}
            disabled={disabled}
          />
        ))}
      </View>
    </View>
  );
}

function GroupChip({
  group,
  chosen,
  onPress,
  disabled,
}: {
  group: MyGroup;
  chosen: boolean;
  onPress: () => void;
  disabled: boolean;
}) {
  const { colors, radii, spacing, typography, minTouchTarget } = useTheme();
  const ink = chosen ? colors.onPrimary : colors.text;
  return (
    <Pressable
      testID={`did-it-group-${group.id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={`Share with ${group.name}`}
      accessibilityState={{ checked: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: minTouchTarget - spacing.sm,
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          borderRadius: radii.pill,
          borderColor: chosen ? colors.primary : colors.outline,
          backgroundColor: chosen ? colors.primary : colors.surface,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Icon
        name={chosen ? { ios: 'checkmark', android: 'check' } : { ios: 'plus', android: 'add' }}
        size={14}
        weight="bold"
        tintColor={ink}
        fallback={null}
      />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
        style={[typography.label, styles.chipText, { color: ink }]}
      >
        {group.name}
      </Text>
    </Pressable>
  );
}

/** After saving: the mark lights up, with the count, where it went, and a way to the journal. */
function Celebration({
  count,
  shared,
  onDone,
  onOpenJournal,
}: {
  count: number;
  shared: number;
  onDone: () => void;
  onOpenJournal: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <SheetFrame testID="did-it-done">
      <Animated.View
        entering={FadeIn.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.Never)}
        style={[styles.centered, { gap: spacing.lg, paddingTop: spacing.sm }]}
        accessible
        accessibilityLiveRegion="polite"
      >
        <MarkBadge celebrate />
        <View style={[styles.centered, { gap: spacing.xs }]}>
          <Text
            accessibilityRole="header"
            style={[typography.title, styles.centeredText, { color: colors.heading }]}
          >
            {shared > 0 ? `Saved and shared with ${groupsLabel(shared)}` : 'Saved to your journal'}
          </Text>
          <Text
            testID="did-it-count"
            style={[typography.body, styles.centeredText, { color: colors.textMuted }]}
          >
            {practiceCountLine(count)}
          </Text>
        </View>
      </Animated.View>
      <SheetActions>
        <Button testID="did-it-finish" label="Done" block onPress={onDone} />
        <Button
          testID="did-it-open-journal"
          variant="secondary"
          label="See it in your journal"
          block
          onPress={onOpenJournal}
        />
      </SheetActions>
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    maxWidth: '100%',
  },
  chipText: { flexShrink: 1 },
  centered: { alignItems: 'center' },
  centeredText: { textAlign: 'center' },
});
