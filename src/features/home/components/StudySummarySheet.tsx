import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/form/Button';
import { SheetActions, SheetFrame, SheetHeader } from '@/components/Sheet';
import { useHomePages } from '@/features/home/api/homeStudies';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { isOfflineError } from '@/lib/errors';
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
  const { colors, typography } = useTheme();
  const home = useHomePages();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (home.isPending) {
    return <SheetFrame testID="study-about-sheet" loading />;
  }
  if (home.isError && !home.data) {
    // Task 6.3: a failed load is not "gone"; say why and offer Try again.
    return (
      <SheetFrame testID="study-about-sheet">
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {isOfflineError(home.error)
            ? 'You’re offline. Connect to the internet to see this study.'
            : 'We couldn’t load this study.'}
        </Text>
        <SheetActions>
          <Button
            testID="study-about-retry"
            label="Try again"
            block
            onPress={() => void home.refetch()}
          />
          <Button
            testID="study-about-close"
            variant="secondary"
            label="Close"
            block
            onPress={close}
          />
        </SheetActions>
      </SheetFrame>
    );
  }
  const page = home.data?.find((p) => p.study !== null && p.study.id === studyId);
  const study = page?.study;
  if (!page || !study) {
    return (
      <SheetFrame testID="study-about-sheet">
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          This study isn’t on Home any more.
        </Text>
        <SheetActions>
          <Button
            testID="study-about-close"
            variant="secondary"
            label="Close"
            block
            onPress={close}
          />
        </SheetActions>
      </SheetFrame>
    );
  }

  return (
    <SheetFrame testID="study-about-sheet">
      <SheetHeader
        eyebrow={`${relativeDayLabel(page.relativeDay)}, ${formatStudyDate(page.date)}`}
        title={study.title}
        description={study.scriptureRef ?? undefined}
      />
      {study.summary ? (
        <ScrollView style={styles.summary} contentContainerStyle={styles.summaryContent}>
          <Text style={[typography.body, { color: colors.text }]}>{study.summary}</Text>
        </ScrollView>
      ) : null}
      <SheetActions>
        <Button
          testID="study-about-open"
          label="Open study"
          block
          icon={OPEN_ICON}
          accessibilityLabel={`Open study: ${study.title}`}
          onPress={() => router.replace({ pathname: '/study/[id]', params: { id: study.id } })}
        />
        <Button
          testID="study-about-close"
          variant="secondary"
          label="Close"
          block
          onPress={close}
        />
      </SheetActions>
    </SheetFrame>
  );
}

const OPEN_ICON = { ios: 'book', android: 'menu_book' } as const;

const styles = StyleSheet.create({
  summary: { flexGrow: 0 },
  summaryContent: { flexGrow: 0 },
});
