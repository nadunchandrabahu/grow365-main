import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import {
  JOURNAL_MAX_LENGTH,
  useDeleteJournalEntry,
  useJournalEntry,
  useSaveJournalEntry,
  type JournalEntry,
} from '@/features/journal/api/journal';
import { StudyLinkPicker } from '@/features/journal/components/StudyLinkPicker';
import { useDraftStore } from '@/features/journal/hooks/useDraftStore';
import {
  NEW_ENTRY_SLOT,
  draftDiffers,
  draftSaveDelayMs,
  type DraftSlot,
} from '@/features/journal/lib/drafts';
import { deviceTimeZone, entryDay, now } from '@/lib/dates';
import { isOfflineError, journalErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/** The counter turns into a countdown once fewer than this many characters are left. */
const NEAR_LIMIT = 500;

type Form = { body: string; studyId: string | null };

/**
 * A new entry from the reader is about that study, so its draft is kept apart from a plain new
 * entry's (opening one never brings back the other's words).
 */
export function draftSlotFor(entryId: string | null, studyParam: string | null): DraftSlot {
  if (entryId !== null) return entryId;
  return studyParam ? `${NEW_ENTRY_SLOT}-${studyParam}` : NEW_ENTRY_SLOT;
}

const numberFormat = new Intl.NumberFormat('en');

/**
 * The journal editor (task 3.2, R7): write, link a study, save; edit or delete an existing entry.
 * What's typed is kept on the phone as an encrypted draft while it differs from what's saved, so
 * closing the app, going back or a failed save never loses it; reopening the entry offers it again
 * ("Restored your unsaved writing", with Discard). Opened as /journal/new (optionally
 * ?studyId= from the reader) or /journal/<id>.
 */
export function JournalEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; studyId?: string }>();
  const entryId = !params.id || params.id === 'new' ? null : params.id;
  const studyParam = entryId === null && params.studyId ? params.studyId : null;
  const entry = useJournalEntry(entryId);

  if (entryId !== null) {
    if (entry.data === null) return <Gone />;
    if (entry.data === undefined) {
      if (entry.isError)
        return (
          <LoadError offline={isOfflineError(entry.error)} retry={() => void entry.refetch()} />
        );
      return <Loading />;
    }
  }
  return (
    <Editor
      key={entryId ?? `new-${studyParam ?? ''}`}
      entryId={entryId}
      entry={entry.data ?? null}
      studyParam={studyParam}
    />
  );
}

function Editor({
  entryId,
  entry,
  studyParam,
}: {
  entryId: string | null;
  entry: JournalEntry | null;
  studyParam: string | null;
}) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const drafts = useDraftStore();
  const save = useSaveJournalEntry();
  const remove = useDeleteJournalEntry();
  const { confirm, dialog } = useConfirm();
  const slot = draftSlotFor(entryId, studyParam);

  // What's saved on the server (a new entry starts empty, linked to the study it came from).
  const savedBody = entry?.body ?? '';
  const savedStudy = entry ? (entry.study?.id ?? null) : studyParam;
  const baseline = useMemo<Form>(
    () => ({ body: savedBody, studyId: savedStudy }),
    [savedBody, savedStudy],
  );

  const [form, setForm] = useState<Form | null>(null);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<Form | null>(null);
  const finished = useRef(false);
  useEffect(() => {
    latest.current = form;
  }, [form]);

  // Start from the draft when it says something different from what's saved.
  useEffect(() => {
    if (form !== null || drafts === null) return;
    let live = true;
    void drafts.get(slot).then((draft) => {
      if (!live) return;
      if (draft && draftDiffers(draft, baseline)) {
        setForm({ body: draft.body, studyId: draft.studyId });
        setRestored(true);
      } else {
        setForm(baseline);
      }
    });
    return () => {
      live = false;
    };
  }, [drafts, slot, baseline, form]);

  // Keep the draft in step with the text: written after a short pause, removed when it matches.
  useEffect(() => {
    if (form === null || drafts === null) return;
    const timer = setTimeout(() => {
      if (finished.current) return;
      if (draftDiffers(form, baseline)) {
        void drafts.set(slot, { ...form, savedAt: now().toISOString() });
      } else {
        void drafts.remove(slot);
      }
    }, draftSaveDelayMs());
    return () => clearTimeout(timer);
  }, [form, baseline, drafts, slot]);

  // Leaving within the pause still keeps the last words.
  useEffect(
    () => () => {
      const last = latest.current;
      if (finished.current || last === null || drafts === null) return;
      if (draftDiffers(last, baseline)) {
        void drafts.set(slot, { ...last, savedAt: now().toISOString() });
      }
    },
    [drafts, slot, baseline],
  );

  if (form === null) return <Loading />;

  const length = form.body.length;
  const left = JOURNAL_MAX_LENGTH - length;
  const changed = entryId === null || draftDiffers(form, baseline);
  const canSave = form.body.trim().length > 0 && left >= 0 && changed && !save.isPending;
  const day = entry ? entryDay(new Date(entry.createdAt), deviceTimeZone()) : null;

  const onSave = () => {
    if (!canSave) return;
    setError(null);
    save.mutate(
      { entryId, body: form.body, studyId: form.studyId },
      {
        onSuccess: async () => {
          finished.current = true;
          await drafts?.remove(slot);
          router.back();
        },
        onError: (e) => {
          setError(journalErrorMessage(e));
          if (drafts && draftDiffers(form, baseline)) {
            void drafts.set(slot, { ...form, savedAt: now().toISOString() });
          }
        },
      },
    );
  };

  const onDelete = () => {
    if (entryId === null) return;
    confirm({
      title: 'Delete this entry?',
      message: 'It will be removed for good. This can’t be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      icon: TRASH_ICON,
      onConfirm: () => {
        setError(null);
        remove.mutate(entryId, {
          onSuccess: async () => {
            finished.current = true;
            await drafts?.remove(slot);
            router.back();
          },
          onError: (e) => setError(journalErrorMessage(e)),
        });
      },
    });
  };

  const discard = () => {
    setForm(baseline);
    setRestored(false);
    void drafts?.remove(slot);
  };

  return (
    <SafeAreaView
      testID="journal-editor-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {dialog}
      <Stack.Screen
        options={{
          headerRight: () => (
            <SaveAction disabled={!canSave} busy={save.isPending} onPress={onSave} />
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.md, gap: spacing.lg }}
        >
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            {day ? day.full : 'New entry'}
          </Text>

          {restored ? (
            <View
              testID="journal-draft-restored"
              accessibilityRole="alert"
              style={[
                styles.restored,
                { gap: spacing.md, paddingLeft: spacing.md, borderLeftColor: colors.accent },
              ]}
            >
              <Text style={[typography.caption, styles.fill, { color: colors.text }]}>
                Restored your unsaved writing.
              </Text>
              <Button
                testID="journal-draft-discard"
                variant="link"
                label="Discard"
                onPress={discard}
              />
            </View>
          ) : null}

          <StudyLinkPicker
            value={form.studyId}
            current={entry?.study ?? null}
            onChange={(studyId) => setForm({ ...form, studyId })}
          />

          <TextInput
            testID="journal-body"
            accessibilityLabel="Journal entry"
            multiline
            autoFocus={entryId === null && !restored}
            maxLength={JOURNAL_MAX_LENGTH}
            value={form.body}
            onChangeText={(body) => setForm({ ...form, body })}
            placeholder="What stood out to you?"
            placeholderTextColor={colors.textMuted}
            textAlignVertical="top"
            scrollEnabled={false}
            style={[
              typography.body,
              styles.body,
              { color: colors.text, paddingVertical: spacing.sm },
            ]}
          />

          <Text
            testID="journal-counter"
            accessibilityLiveRegion={left < NEAR_LIMIT ? 'polite' : 'none'}
            style={[
              typography.caption,
              styles.counter,
              { color: left < NEAR_LIMIT ? colors.textDanger : colors.textMuted },
            ]}
          >
            {left < NEAR_LIMIT
              ? `${numberFormat.format(left)} characters left`
              : `${numberFormat.format(length)} / ${numberFormat.format(JOURNAL_MAX_LENGTH)}`}
          </Text>

          {error ? (
            <Text
              testID="journal-error"
              accessibilityRole="alert"
              style={[typography.body, { color: colors.textDanger }]}
            >
              {error}
            </Text>
          ) : null}

          {entryId !== null ? (
            <View style={[styles.start, { marginTop: spacing.xl }]}>
              <Button
                testID="journal-delete"
                variant="link"
                label="Delete entry"
                busy={remove.isPending}
                onPress={onDelete}
              />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SaveAction({
  disabled,
  busy,
  onPress,
}: {
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const { colors, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID="journal-save"
      accessibilityRole="button"
      accessibilityLabel="Save entry"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[styles.save, { minWidth: minTouchTarget, minHeight: minTouchTarget }]}
    >
      {busy ? (
        <ActivityIndicator color={colors.link} />
      ) : (
        <Text style={[typography.label, { color: disabled ? colors.textMuted : colors.link }]}>
          Save
        </Text>
      )}
    </Pressable>
  );
}

function Loading() {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel="Loading the entry"
      style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
    >
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

function Gone() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  return (
    <View
      testID="journal-entry-gone"
      style={[
        styles.fill,
        styles.centered,
        { padding: spacing.xl, gap: spacing.lg, backgroundColor: colors.background },
      ]}
    >
      <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
        This entry no longer exists.
      </Text>
      <Button
        testID="journal-gone-back"
        variant="secondary"
        label="Back to journal"
        onPress={() => router.back()}
      />
    </View>
  );
}

function LoadError({ offline, retry }: { offline: boolean; retry: () => void }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      style={[
        styles.fill,
        styles.centered,
        { padding: spacing.xl, gap: spacing.lg, backgroundColor: colors.background },
      ]}
    >
      <Text
        accessibilityRole="alert"
        style={[typography.body, styles.centeredText, { color: colors.text }]}
      >
        {offline
          ? 'You’re offline. Connect to the internet to open this entry.'
          : 'We couldn’t open this entry.'}
      </Text>
      <Button testID="journal-entry-retry" variant="secondary" label="Try again" onPress={retry} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  start: { alignSelf: 'flex-start' },
  body: { minHeight: 220 },
  counter: { textAlign: 'right' },
  restored: { flexDirection: 'row', alignItems: 'center', borderLeftWidth: 3 },
  save: { alignItems: 'center', justifyContent: 'center' },
});

const TRASH_ICON = { ios: 'trash', android: 'delete' } as const;
