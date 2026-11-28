import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import type { HomePage, HomeStudy } from '@/features/home/api/homeStudies';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { useTheme } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

const MISSING: Record<HomePage['relativeDay'], string> = {
  [-1]: 'There was no study yesterday.',
  0: 'Today’s study isn’t ready yet. Check back later.',
  1: 'Tomorrow’s study isn’t ready yet. Check back later.',
};

/**
 * One home page (SPEC §2): the day and date, the study name, its scripture, and one large cover
 * that opens the reader. A day without a study keeps its page with a calm note.
 */
export function StudyPage({ page }: { page: HomePage }) {
  const { colors, spacing, radii, typography } = useTheme();
  const label = relativeDayLabel(page.relativeDay);

  return (
    <View
      style={[
        styles.fill,
        { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.md },
      ]}
    >
      <View style={{ gap: spacing.xxs }}>
        <Text style={[typography.label, { color: colors.textAccent }]}>{label}</Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          {formatStudyDate(page.date)}
        </Text>
      </View>
      {page.study ? (
        <>
          <View style={{ gap: spacing.xxs }}>
            <Text style={[typography.title, { color: colors.heading }]} numberOfLines={3}>
              {page.study.title}
            </Text>
            {page.study.scriptureRef ? (
              <Text style={[typography.body, { color: colors.textMuted }]}>
                {page.study.scriptureRef}
              </Text>
            ) : null}
          </View>
          <CoverCard study={page.study} relativeDay={page.relativeDay} />
        </>
      ) : (
        <View
          testID={`home-missing-${page.relativeDay}`}
          style={[
            styles.fill,
            styles.centered,
            {
              borderRadius: radii.lg,
              borderColor: colors.border,
              padding: spacing.xl,
              marginBottom: spacing.lg,
            },
            styles.dashed,
          ]}
        >
          <Text style={[typography.body, styles.centeredText, { color: colors.textMuted }]}>
            {MISSING[page.relativeDay]}
          </Text>
        </View>
      )}
    </View>
  );
}

function CoverCard({
  study,
  relativeDay,
}: {
  study: HomeStudy;
  relativeDay: HomePage['relativeDay'];
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { colors, spacing, radii, typography } = useTheme();
  const day = relativeDayLabel(relativeDay).toLowerCase();

  return (
    <Pressable
      testID={`home-card-${relativeDay}`}
      accessibilityRole="button"
      accessibilityLabel={`Open ${day}’s study: ${study.title}`}
      onPress={() => router.push({ pathname: '/study/[id]', params: { id: study.id } })}
      style={[styles.fill, { marginBottom: spacing.lg }]}
    >
      {({ pressed }) => (
        // Press feedback (tens of times a day): a 120 ms settle to 0.97, on the UI thread.
        <Animated.View
          style={[
            styles.fill,
            styles.card,
            {
              borderRadius: radii.lg,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              transform: [{ scale: pressed && !reduceMotion ? 0.97 : 1 }],
              opacity: pressed && reduceMotion ? 0.85 : 1,
              transitionProperty: ['transform', 'opacity'],
              transitionDuration: 120,
              transitionTimingFunction: EASE_OUT,
            },
          ]}
        >
          {study.coverUrl ? (
            <Image
              testID={`home-cover-${relativeDay}`}
              source={{ uri: study.coverUrl }}
              style={styles.fill}
              contentFit="cover"
              transition={reduceMotion ? 0 : 200}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View
              testID={`home-cover-placeholder-${relativeDay}`}
              style={[styles.fill, styles.centered, { gap: spacing.sm }]}
            >
              <View style={[styles.accentBar, { backgroundColor: colors.accent }]} />
              <Text style={[typography.heading, { color: colors.heading }]}>Grow365</Text>
            </View>
          )}
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  dashed: { borderWidth: 1, borderStyle: 'dashed' },
  accentBar: { width: 40, height: 4, borderRadius: 2 },
});
