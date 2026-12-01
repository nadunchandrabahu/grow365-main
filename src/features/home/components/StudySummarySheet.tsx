import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { useHomePages } from '@/features/home/api/homeStudies';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { useTheme } from '@/theme';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A home study's whole summary (home redesign, 2026-12-01), opened as /study/about/<study id>
 * from a card's More: the day, title, scripture and summary, with Open study. It reads the home
 * studies already loaded, so it opens instantly; a study no longer on Home says so.
 */
export function StudySummarySheet() {
  const params = useLocalSearchParams<{ id: string }>();
  const studyId = typeof params.id === 'string' && UUID.test(params.id) ? params.id : null;
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const home = useHomePages();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const frame = { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg };

  if (home.isPending) {
    return (
      <View testID="study-about-sheet" style={[frame, styles.centered]}>
        <ActivityIndicator accessibilityLabel="Loading" color={colors.primary} />
      </View>
    );
  }
  const page = home.data?.find((p) => p.study !== null && p.study.id === studyId);
  const study = page?.study;
  if (!page || !study) {
    return (
      <View testID="study-about-sheet" style={frame}>
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          This study isn’t on Home any more.
        </Text>
        <View style={styles.start}>
          <Button testID="study-about-close" variant="secondary" label="Close" onPress={close} />
        </View>
      </View>
    );
  }

  return (
    <View testID="study-about-sheet" style={frame}>
      <View style={{ gap: spacing.xs }}>
        <Text style={[typography.label, { color: colors.textAccent }]}>
          {`${relativeDayLabel(page.relativeDay)}, ${formatStudyDate(page.date)}`}
        </Text>
        <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
          {study.title}
        </Text>
        {study.scriptureRef ? (
          <Text style={[typography.body, { color: colors.textMuted }]}>{study.scriptureRef}</Text>
        ) : null}
      </View>
      {study.summary ? (
        <ScrollView style={styles.summary} contentContainerStyle={styles.summaryContent}>
          <Text style={[typography.body, { color: colors.text }]}>{study.summary}</Text>
        </ScrollView>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          testID="study-about-open"
          label="Open study"
          accessibilityLabel={`Open study: ${study.title}`}
          onPress={() => router.replace({ pathname: '/study/[id]', params: { id: study.id } })}
        />
        <Button testID="study-about-close" variant="link" label="Close" onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  summary: { flexGrow: 0 },
  summaryContent: { flexGrow: 0 },
});
