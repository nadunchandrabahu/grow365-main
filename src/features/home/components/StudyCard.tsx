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
import type { HomeSpecial, NextSpecial } from '@/features/home/api/homeSpecials';
import type { HomePage, HomeStudy } from '@/features/home/api/homeStudies';
import { CardDidItButton } from '@/features/practice/components/CardDidItButton';
import { formatStudyDate, relativeDayLabel } from '@/lib/dates';
import { specialBadge, specialStudyName } from '@/lib/specials';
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

type CoverMotion = StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;

type Props = {
  page: HomePage;
  /** The cover's parallax drift, driven by the carousel's scroll on the UI thread. */
  coverMotion?: CoverMotion;
};

/**
 * The badge over the cover: Today in brand orange, other days in the title's dark glass, and a
 * special in cream with navy text (it shows on a photo and on the brand-blue no-cover panel alike).
 */
type BadgeTone = 'accent' | 'cream' | 'glass';

/** What a filled card shows, whether it's a day's study or a special (6.1g). */
type CardContent = {
  /** The testID suffix: the relative day (-1, 0, 1) or `special-<n>`. */
  testKey: string;
  badge: { label: string; tone: BadgeTone };
  /** The line under the cover: the study's date, or how long a special stays open. */
  caption: string;
  /** What the card opens, in a sentence: "today’s study", "the Christmas special". */
  name: string;
  study: HomeStudy;
  /** The day the study is for this time; "I did it"'s 20 seconds are kept for it (R1a). */
  forDate: string;
};

function useCardFrame() {
  const { colors, radii } = useTheme();
  return { borderRadius: radii.xl, backgroundColor: colors.surface, borderColor: colors.border };
}

/**
 * One day's card on Home (SPEC §2): the cover photo with the day, title and scripture over a dark
 * fade at its foot, and under it the date and the start of the summary. Tapping the card opens the
 * reader; Read more (shown only when the summary is cut short) opens the whole summary in a sheet.
 * A day without a study keeps its card with a calm note.
 */
export function StudyCard({ page, coverMotion }: Props) {
  const frame = useCardFrame();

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
      <StudyCardBody
        content={{
          testKey: String(page.relativeDay),
          badge: {
            label: relativeDayLabel(page.relativeDay),
            tone: page.relativeDay === 0 ? 'accent' : 'glass',
          },
          caption: formatStudyDate(page.date),
          name: `${relativeDayLabel(page.relativeDay).toLowerCase()}’s study`,
          study: page.study,
          forDate: page.date,
        }}
        coverMotion={coverMotion}
      />
    </View>
  );
}

/**
 * A special study open today (6.1g, SPEC R14): the same card as a day's, with the special's name
 * as its badge and how long it stays open under the cover.
 */
export function SpecialCard({
  special,
  index,
  coverMotion,
}: {
  special: HomeSpecial;
  /** Its place among the open specials, for testIDs. */
  index: number;
  coverMotion?: CoverMotion;
}) {
  const frame = useCardFrame();
  return (
    <View style={[styles.fill, styles.card, frame]}>
      <StudyCardBody
        content={{
          testKey: `special-${index}`,
          badge: { label: specialBadge(special.label), tone: 'cream' },
          caption: `Open until ${formatStudyDate(special.closesOn)}`,
          name: specialStudyName(special.label),
          study: special,
          forDate: special.studyDate,
        }}
        coverMotion={coverMotion}
      />
    </View>
  );
}

/**
 * The quiet card after Tomorrow when no special is open (most of the year): what the card is for,
 * and the next special once it's in.
 */
export function SpecialEmptyCard({ next }: { next: NextSpecial | null }) {
  const frame = useCardFrame();
  const { colors, spacing, typography } = useTheme();
  return (
    <View testID="home-special-empty" style={[styles.fill, styles.card, styles.dashed, frame]}>
      <View style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.sm }]}>
        <Text style={[typography.label, { color: colors.textAccent }]}>Special</Text>
        <Text
          style={[
            typography.body,
            styles.centeredText,
            { color: colors.text, marginTop: spacing.md },
          ]}
        >
          No special study right now.
        </Text>
        <Text style={[typography.caption, styles.centeredText, { color: colors.textMuted }]}>
          Studies for Christmas, Easter and other events appear here in the weeks around them.
        </Text>
        {next ? (
          <Text
            testID="home-special-next"
            style={[
              typography.label,
              styles.centeredText,
              { color: colors.text, marginTop: spacing.md },
            ]}
          >
            {`Next: ${specialBadge(next.label)}, from ${formatStudyDate(next.opensOn)}`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function StudyCardBody({
  content,
  coverMotion,
}: {
  content: CardContent;
  coverMotion?: CoverMotion;
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { colors, spacing, typography } = useTheme();
  const [summaryCut, setSummaryCut] = useState(false);
  const { testKey, study } = content;

  return (
    <>
      <Pressable
        testID={`home-card-${testKey}`}
        accessibilityRole="button"
        // A screen reader hears the card as one button, so its label carries what's on it.
        accessibilityLabel={studyCardLabel(content.name, study)}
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
              <Cover study={study} testKey={testKey} coverMotion={coverMotion} />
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
              <Badge label={content.badge.label} tone={content.badge.tone} />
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
                // The row of buttons (I did it, Read more) sits right under it.
                paddingBottom: 0,
                gap: spacing.xs,
              }}
            >
              <Text
                style={[typography.caption, { color: colors.textMuted }]}
                maxFontSizeMultiplier={1.6}
              >
                {content.caption}
              </Text>
              {study.summary ? (
                <View>
                  <Text
                    testID={`home-summary-${testKey}`}
                    style={[typography.body, { color: colors.text }]}
                    numberOfLines={SUMMARY_LINES}
                    maxFontSizeMultiplier={1.4}
                  >
                    {study.summary}
                  </Text>
                  {/* An invisible copy without the line limit tells whether the summary is cut. */}
                  <Text
                    testID={`home-summary-measure-${testKey}`}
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
      {/* Their own buttons beside the card's, so a screen reader reaches each. "I did it" (6.1h)
          on the left; Read more (2026-12-04, only when the summary is cut short) on the right,
          where the reading ends. */}
      <View
        style={[
          styles.moreRow,
          {
            gap: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: spacing.md,
          },
        ]}
      >
        <CardDidItButton
          testKey={testKey}
          studyId={study.id}
          forDate={content.forDate}
          name={content.name}
        />
        {study.summary && summaryCut ? (
          <PillButton
            testID={`home-more-${testKey}`}
            label="Read more"
            accessibilityLabel={`More about ${content.name}`}
            icon={{ ios: 'chevron.right', android: 'chevron_right' }}
            onPress={() => router.push({ pathname: '/study/about/[id]', params: { id: study.id } })}
          />
        ) : null}
      </View>
    </>
  );
}

/** "Open today’s study: <title>, <scripture>. <summary>" (the parts that exist). */
export function cardLabel(day: string, study: HomeStudy): string {
  return studyCardLabel(`${day.toLowerCase()}’s study`, study);
}

/** "Open <name>: <title>, <scripture>. <summary>", for a day's card or a special's (6.1g). */
export function studyCardLabel(name: string, study: HomeStudy): string {
  const scripture = study.scriptureRef ? `, ${study.scriptureRef}` : '';
  const summary = study.summary ? `. ${study.summary}` : '';
  return `Open ${name}: ${study.title}${scripture}${summary}`;
}

function Cover({
  study,
  testKey,
  coverMotion,
}: {
  study: HomeStudy;
  testKey: string;
  coverMotion?: CoverMotion;
}) {
  const reduceMotion = useReducedMotion();
  const { colors, spacing, typography } = useTheme();

  if (!study.coverUrl) {
    // No cover: a quiet brand panel, so the title still sits on the fade like the others.
    return (
      <View
        testID={`home-cover-placeholder-${testKey}`}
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
        testID={`home-cover-${testKey}`}
        source={{ uri: study.coverUrl }}
        style={styles.fill}
        contentFit="cover"
        transition={reduceMotion ? 0 : 250}
        accessibilityIgnoresInvertColors
      />
    </Animated.View>
  );
}

/** Today in brand orange, a special in cream, the other days in the title's dark glass. */
function Badge({ label, tone }: { label: string; tone: BadgeTone }) {
  const { colors, spacing, radii, typography } = useTheme();
  // The scrim is dark and onScrim light in every theme, so the cream pill always reads.
  const fill = { accent: colors.accent, cream: colors.onScrim, glass: colors.scrim }[tone];
  const text = { accent: colors.onAccent, cream: colors.scrim, glass: colors.onScrim }[tone];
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
            backgroundColor: fill,
            opacity: tone === 'glass' ? 0.78 : 1,
          },
        ]}
      />
      <Text
        style={[typography.label, { color: text }]}
        maxFontSizeMultiplier={1.4}
        numberOfLines={1}
      >
        {label}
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
  // A long special name stops short of the card's far edge (it's cut to one line).
  chip: { position: 'absolute', overflow: 'hidden', maxWidth: '80%' },
  placeholder: { alignItems: 'center' },
  accentBar: { width: 40, height: ACCENT_BAR_HEIGHT, borderRadius: 2 },
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  moreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
