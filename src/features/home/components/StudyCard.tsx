import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cubicBezier,
  useReducedMotion,
  type AnimatedStyle,
} from 'react-native-reanimated';

import { PILL_HEIGHT, PillButton } from '@/components/PillButton';
import type { HomePage, HomeStudy } from '@/features/home/api/homeStudies';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { spacing as SPACE, typography as TYPE, useTheme, withAlpha } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/** The summary shows this many lines on the card; More opens the rest in a sheet. */
export const SUMMARY_LINES = 3;

/** The cover's text and the summary stop growing with the phone's text size at these scales. */
const COVER_TEXT_MAX_SCALE = 1.6;
const SUMMARY_MAX_SCALE = 1.4;
/** Where the no-cover panel's wordmark starts, and its accent bar. */
const PLACEHOLDER_TOP = SPACE.xxxl + SPACE.xl;
const ACCENT_BAR_HEIGHT = 4;

/**
 * Task 6.3: the least height a card needs to show everything without overlap at the phone's text
 * size (`fontScale`). Over the cover: the day chip or the no-cover wordmark, then a three-line
 * title and the scripture. Under it: the date, the summary's lines and Read more. The carousel is
 * at least this tall, so with large text Home scrolls rather than the title running into the chip
 * and Read more being cut off (seen at Android's largest font size).
 */
export function minCardHeight(fontScale: number): number {
  const cover = Math.min(Math.max(fontScale, 1), COVER_TEXT_MAX_SCALE);
  const summary = Math.min(Math.max(fontScale, 1), SUMMARY_MAX_SCALE);
  const chip = SPACE.lg + TYPE.label.lineHeight * summary + 2 * SPACE.xs;
  const wordmark = PLACEHOLDER_TOP + ACCENT_BAR_HEIGHT + SPACE.sm + TYPE.heading.lineHeight;
  const title =
    3 * TYPE.title.lineHeight * cover + SPACE.xxs + TYPE.label.lineHeight * cover + SPACE.lg;
  const body =
    SPACE.md +
    TYPE.caption.lineHeight * cover +
    SPACE.xs +
    SUMMARY_LINES * TYPE.body.lineHeight * summary +
    SPACE.sm +
    PILL_HEIGHT +
    SPACE.md;
  return Math.ceil(Math.max(chip, wordmark) + SPACE.md + title + body);
}

/** How far the cover drifts sideways while its card is swiped (parallax), each way. */
export const COVER_DRIFT = 24;

/**
 * The fade over the lower part of the cover: a long, soft ramp so the photo stays visible, dark
 * enough where the title sits that cream text keeps at least 7:1 even over white (0.78 navy over
 * white is #404C5D; cream on it is about 7.6:1).
 */
function scrimGradient(scrim: string): string {
  return (
    `linear-gradient(to bottom, ${withAlpha(scrim, 0)} 0%, ${withAlpha(scrim, 0.3)} 30%, ` +
    `${withAlpha(scrim, 0.78)} 62%, ${withAlpha(scrim, 0.92)} 100%)`
  );
}

const MISSING: Record<HomePage['relativeDay'], string> = {
  [-1]: 'There was no study yesterday.',
  0: 'Today’s study isn’t ready yet. Check back later.',
  1: 'Tomorrow’s study isn’t ready yet. Check back later.',
};

type Props = {
  page: HomePage;
  /** The cover's parallax drift, driven by the carousel's scroll on the UI thread. */
  coverMotion?: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
};

/**
 * One day's card on Home (SPEC §2): the cover photo with the day, title and scripture over a dark
 * fade at its foot, and under it the date and the start of the summary. Tapping the card opens the
 * reader; Read more (shown only when the summary is cut short) opens the whole summary in a sheet.
 * A day without a study keeps its card with a calm note.
 */
export function StudyCard({ page, coverMotion }: Props) {
  const { colors, radii } = useTheme();
  const frame = {
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };

  if (!page.study) {
    return (
      <View
        testID={`home-missing-${page.relativeDay}`}
        style={[styles.fill, styles.card, styles.dashed, frame]}
      >
        <MissingDay page={page} />
      </View>
    );
  }
  return (
    <View style={[styles.fill, styles.card, frame]}>
      <StudyCardBody page={page} study={page.study} coverMotion={coverMotion} />
    </View>
  );
}

function StudyCardBody({
  page,
  study,
  coverMotion,
}: {
  page: HomePage;
  study: HomeStudy;
  coverMotion?: Props['coverMotion'];
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { colors, spacing, typography } = useTheme();
  const [summaryCut, setSummaryCut] = useState(false);
  const day = relativeDayLabel(page.relativeDay);

  return (
    <>
      <Pressable
        testID={`home-card-${page.relativeDay}`}
        accessibilityRole="button"
        // A screen reader hears the card as one button, so its label carries what's on it.
        accessibilityLabel={cardLabel(day, study)}
        onPress={() => router.push({ pathname: '/study/[id]', params: { id: study.id } })}
        style={styles.fill}
      >
        {({ pressed }) => (
          // Press feedback (tens of times a day): a 120 ms settle, on the UI thread.
          <Animated.View
            style={[
              styles.fill,
              {
                transform: [{ scale: pressed && !reduceMotion ? 0.985 : 1 }],
                opacity: pressed ? 0.9 : 1,
                transitionProperty: ['transform', 'opacity'],
                transitionDuration: 120,
                transitionTimingFunction: EASE_OUT,
              },
            ]}
          >
            <View style={[styles.fill, styles.clip]}>
              <Cover study={study} relativeDay={page.relativeDay} coverMotion={coverMotion} />
              {/* The fade: clear at the top, near-solid where the title sits. */}
              <View
                pointerEvents="none"
                style={[
                  styles.scrim,
                  {
                    backgroundImage: scrimGradient(colors.scrim),
                  },
                ]}
              />
              <DayChip relativeDay={page.relativeDay} />
              <View
                style={[
                  styles.overlay,
                  { padding: spacing.lg, paddingTop: spacing.xxl, gap: spacing.xxs },
                ]}
              >
                <Text
                  style={[typography.title, { color: colors.onScrim }]}
                  numberOfLines={3}
                  maxFontSizeMultiplier={1.6}
                >
                  {study.title}
                </Text>
                {study.scriptureRef ? (
                  <Text
                    style={[typography.label, { color: colors.onScrim }]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.6}
                  >
                    {study.scriptureRef}
                  </Text>
                ) : null}
              </View>
            </View>
            <View
              style={{
                paddingHorizontal: spacing.lg,
                paddingTop: spacing.md,
                paddingBottom: study.summary && summaryCut ? 0 : spacing.lg,
                gap: spacing.xs,
              }}
            >
              <Text
                style={[typography.caption, { color: colors.textMuted }]}
                maxFontSizeMultiplier={1.6}
              >
                {formatStudyDate(page.date)}
              </Text>
              {study.summary ? (
                <View>
                  <Text
                    testID={`home-summary-${page.relativeDay}`}
                    style={[typography.body, { color: colors.text }]}
                    numberOfLines={SUMMARY_LINES}
                    maxFontSizeMultiplier={1.4}
                  >
                    {study.summary}
                  </Text>
                  {/* An invisible copy without the line limit tells whether the summary is cut. */}
                  <Text
                    testID={`home-summary-measure-${page.relativeDay}`}
                    style={[typography.body, styles.measure]}
                    maxFontSizeMultiplier={1.4}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    onTextLayout={(event) =>
                      setSummaryCut(event.nativeEvent.lines.length > SUMMARY_LINES)
                    }
                  >
                    {study.summary}
                  </Text>
                </View>
              ) : null}
            </View>
          </Animated.View>
        )}
      </Pressable>
      {study.summary && summaryCut ? (
        // Its own button beside the card's, so a screen reader reaches both. Redesign
        // (2026-12-04): a soft pill at the card's foot, on the right where the reading ends.
        <View
          style={[
            styles.moreRow,
            { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
          ]}
        >
          <PillButton
            testID={`home-more-${page.relativeDay}`}
            label="Read more"
            accessibilityLabel={`More about ${day.toLowerCase()}’s study`}
            icon={{ ios: 'chevron.right', android: 'chevron_right' }}
            onPress={() => router.push({ pathname: '/study/about/[id]', params: { id: study.id } })}
          />
        </View>
      ) : null}
    </>
  );
}

/** "Open today’s study: <title>, <scripture>. <summary>" (the parts that exist). */
export function cardLabel(day: string, study: HomeStudy): string {
  const scripture = study.scriptureRef ? `, ${study.scriptureRef}` : '';
  const summary = study.summary ? `. ${study.summary}` : '';
  return `Open ${day.toLowerCase()}’s study: ${study.title}${scripture}${summary}`;
}

function Cover({
  study,
  relativeDay,
  coverMotion,
}: {
  study: HomeStudy;
  relativeDay: HomePage['relativeDay'];
  coverMotion?: Props['coverMotion'];
}) {
  const reduceMotion = useReducedMotion();
  const { colors, spacing, typography } = useTheme();

  if (!study.coverUrl) {
    // No cover: a quiet brand panel, so the title still sits on the fade like the others.
    return (
      <View
        testID={`home-cover-placeholder-${relativeDay}`}
        style={[
          styles.fill,
          styles.placeholder,
          {
            backgroundImage: `linear-gradient(160deg, ${colors.brandPanel} 0%, ${colors.scrim} 100%)`,
            paddingTop: PLACEHOLDER_TOP,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={[styles.accentBar, { backgroundColor: colors.accent }]} />
        {/* Decorative, so it keeps its size: minCardHeight leaves room for it as it is. */}
        <Text style={[typography.heading, { color: colors.onScrim }]} maxFontSizeMultiplier={1}>
          Grow365
        </Text>
      </View>
    );
  }
  return (
    // Wider than the card by the drift on each side, so the parallax never shows an edge.
    <Animated.View
      style={[styles.coverFrame, { left: -COVER_DRIFT, right: -COVER_DRIFT }, coverMotion]}
    >
      <Image
        testID={`home-cover-${relativeDay}`}
        source={{ uri: study.coverUrl }}
        style={styles.fill}
        contentFit="cover"
        transition={reduceMotion ? 0 : 250}
        accessibilityIgnoresInvertColors
      />
    </Animated.View>
  );
}

/** Today in brand orange; the other days in the dark glass the title uses. */
function DayChip({ relativeDay }: { relativeDay: HomePage['relativeDay'] }) {
  const { colors, spacing, radii, typography } = useTheme();
  const today = relativeDay === 0;
  return (
    <View
      style={[
        styles.chip,
        {
          top: spacing.lg,
          left: spacing.lg,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
        },
      ]}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radii.pill,
            backgroundColor: today ? colors.accent : colors.scrim,
            opacity: today ? 1 : 0.78,
          },
        ]}
      />
      <Text
        style={[typography.label, { color: today ? colors.onAccent : colors.onScrim }]}
        maxFontSizeMultiplier={1.4}
      >
        {relativeDayLabel(relativeDay)}
      </Text>
    </View>
  );
}

function MissingDay({ page }: { page: HomePage }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.sm }]}>
      <Text style={[typography.label, { color: colors.textAccent }]}>
        {relativeDayLabel(page.relativeDay)}
      </Text>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {formatStudyDate(page.date)}
      </Text>
      <Text
        style={[
          typography.body,
          styles.centeredText,
          { color: colors.text, marginTop: spacing.md },
        ]}
      >
        {MISSING[page.relativeDay]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  clip: { overflow: 'hidden' },
  dashed: { borderWidth: 1, borderStyle: 'dashed' },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  coverFrame: { position: 'absolute', top: 0, bottom: 0 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '72%' },
  overlay: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  chip: { position: 'absolute', overflow: 'hidden' },
  placeholder: { alignItems: 'center' },
  accentBar: { width: 40, height: ACCENT_BAR_HEIGHT, borderRadius: 2 },
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  moreRow: { alignItems: 'flex-end' },
});
