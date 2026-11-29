import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useHomePages, type HomePage } from '@/features/home/api/homeStudies';
import type { JournalStudyLink } from '@/features/journal/api/journal';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

export type LinkOption = { id: string; title: string; detail: string };

/**
 * The studies an entry can link to: the ones the person can open now (yesterday, today,
 * tomorrow: R2 only allows links to accessible studies), plus the entry's current link if it's
 * older, so editing never silently drops it. My Studies (3.3) can add more later.
 */
export function linkOptions(pages: HomePage[] | undefined, current: JournalStudyLink | null) {
  const options: LinkOption[] = (pages ?? []).flatMap((page) =>
    page.study
      ? [
          {
            id: page.study.id,
            title: page.study.title,
            detail: `${relativeDayLabel(page.relativeDay)}, ${formatStudyDate(page.date)}`,
          },
        ]
      : [],
  );
  if (current && !options.some((o) => o.id === current.id)) {
    options.unshift({
      id: current.id,
      title: current.title ?? 'Linked study',
      detail: current.date ? formatStudyDate(current.date) : 'Linked earlier',
    });
  }
  return options;
}

type Props = {
  value: string | null;
  current: JournalStudyLink | null;
  onChange: (studyId: string | null) => void;
  /** testID prefix: the journal's by default; group posts (task 4.3) use their own. */
  testIDPrefix?: string;
  /** What "No study" means where the picker is used. */
  noneDetail?: string;
};

/** "Link a study": a row showing the choice; tap to open a short list of radio options. */
export function StudyLinkPicker({
  value,
  current,
  onChange,
  testIDPrefix = 'journal-link',
  noneDetail = 'Keep this entry on its own',
}: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const home = useHomePages();
  const [open, setOpen] = useState(false);
  const options = linkOptions(home.data, current);
  const selected = options.find((o) => o.id === value) ?? null;

  const choose = (studyId: string | null) => {
    onChange(studyId);
    setOpen(false);
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Pressable
        testID={`${testIDPrefix}-toggle`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={selected ? `Linked study: ${selected.title}. Change` : 'Link a study'}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [
          styles.toggle,
          {
            minHeight: minTouchTarget,
            paddingHorizontal: spacing.md,
            gap: spacing.sm,
            borderRadius: radii.md,
            borderColor: colors.outline,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <View
          style={[styles.mark, { backgroundColor: selected ? colors.accent : colors.border }]}
        />
        <View style={styles.fill}>
          {selected ? (
            <>
              <Text numberOfLines={1} style={[typography.label, { color: colors.text }]}>
                {selected.title}
              </Text>
              <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
                {selected.detail}
              </Text>
            </>
          ) : (
            <Text style={[typography.label, { color: colors.link }]}>Link a study</Text>
          )}
        </View>
        <Text style={[typography.caption, { color: colors.link }]}>
          {open ? 'Close' : selected ? 'Change' : 'Choose'}
        </Text>
      </Pressable>

      {open ? (
        <View accessibilityRole="radiogroup" style={{ gap: spacing.xxs }}>
          {options.map((option) => (
            <Option
              key={option.id}
              testID={`${testIDPrefix}-option-${option.id}`}
              title={option.title}
              detail={option.detail}
              checked={option.id === value}
              onPress={() => choose(option.id)}
            />
          ))}
          <Option
            testID={`${testIDPrefix}-none`}
            title="No study"
            detail={noneDetail}
            checked={value === null}
            onPress={() => choose(null)}
          />
          {home.isPending ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Loading this week’s studies…
            </Text>
          ) : home.isError && !home.data ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {isOfflineError(home.error)
                ? 'You’re offline. Connect to link yesterday’s, today’s or tomorrow’s study.'
                : 'We couldn’t load the studies to link.'}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Option({
  testID,
  title,
  detail,
  checked,
  onPress,
}: {
  testID: string;
  title: string;
  detail: string;
  checked: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={`${title}, ${detail}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { minHeight: minTouchTarget, gap: spacing.md, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={[styles.radio, { borderColor: checked ? colors.primary : colors.outline }]}>
        {checked ? <View style={[styles.radioDot, { backgroundColor: colors.primary }]} /> : null}
      </View>
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[typography.body, { color: colors.text }]}>
          {title}
        </Text>
        <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

const RADIO = 20;
const styles = StyleSheet.create({
  fill: { flex: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  mark: { width: 3, alignSelf: 'stretch', marginVertical: 10, borderRadius: 2 },
  option: { flexDirection: 'row', alignItems: 'center' },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: RADIO / 2, height: RADIO / 2, borderRadius: RADIO / 4 },
});
