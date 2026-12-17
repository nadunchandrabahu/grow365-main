import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Icon } from '@/components/Icon';
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Linking, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  cubicBezier,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  Keyframe,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { groupsKeys } from '@/features/groups/api/groups';
import { type HomeSpecials, useHomeSpecials } from '@/features/home/api/homeSpecials';
import { homeKeys, type HomePage, useHomePages } from '@/features/home/api/homeStudies';
import { keptWithoutBookmark, useMyLibrary, useSetBookmark } from '@/features/library/api/library';
import { useMarkReminderOfferDue } from '@/features/notifications/api/reminderOffer';
import { doneTodayFor, usePracticeStatus } from '@/features/practice/api/practice';
import { PRACTICED_TODAY } from '@/features/practice/components/CardDidItButton';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { usePracticeRead, usePracticeTimer } from '@/features/practice/hooks/usePracticeReads';
import { recordStudyView, type ReaderStudy, useStudy } from '@/features/reader/api/study';
import { useFullScreenHint, useImmersive } from '@/features/reader/hooks/useImmersive';
import { useViewTracking } from '@/features/reader/hooks/useViewTracking';
import { parseReaderMessage } from '@/features/reader/lib/messages';
import { decideNavigation, isMessageFromStudy } from '@/features/reader/lib/navigation';
import { streakKeys } from '@/features/streak/api/streak';
import { READER_SCRIPTS } from '@/features/reader/lib/pageScripts';
import {
  classifyLoadError,
  type ReaderStatus,
  readerStatus,
} from '@/features/reader/lib/readerStatus';
import { READER_WEBVIEW_PROPS } from '@/features/reader/lib/webviewProps';
import { bookmarkErrorMessage, isOfflineError, studyErrorMessage } from '@/lib/errors';
import { specialName } from '@/lib/specials';
import { useTheme, withAlpha } from '@/theme';

// The app icon's artwork (scripts/make-icons.cjs), shown as a rounded tile.
const APP_LOGO = require('../../../../assets/images/app-icon/logo.png') as number;
const LOGO_SIZE = 88;
/** The opening line: a short orange segment travelling along a faint track. */
const LINE_WIDTH = 132;
const LINE_SEGMENT = 44;

const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** The bars' slide in and out of full-screen reading: the iOS sheet curve, quick then gentle. */
const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const BARS_HIDE_MS = 340;
const BARS_SHOW_MS = 280;
/** How long "I did it"'s locked explanation stays above the bar. */
export const LOCKED_HINT_MS = 3000;

/** The logo settles in as the study opens (once per opening): a slight rise in scale, no bounce. */
const LOGO_ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.9 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(420);

/** The bookmark icon catches as it's set or cleared: a quick settle from slightly small. */
const ICON_CATCH = new Keyframe({
  0: { opacity: 0.4, transform: [{ scale: 0.7 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(220);

/** What Home already knows about the study, so the opening screen shows it at once. */
type Preview = { title: string; coverUrl: string | null; scriptureRef: string | null };

function useHomePreview(studyId: string): Preview | null {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'signed-out';
  const pages = queryClient.getQueryData<HomePage[]>(homeKeys.studies(userId));
  // A special's card (6.1g) knows it too.
  const specials = queryClient.getQueryData<HomeSpecials>(homeKeys.specials(userId));
  const study =
    pages?.find((page) => page.study?.id === studyId)?.study ??
    specials?.open.find((special) => special.id === studyId);
  return study
    ? { title: study.title, coverUrl: study.coverUrl, scriptureRef: study.scriptureRef }
    : null;
}

/**
 * The study reader (task 2.5, SPEC §7, .claude/rules/reader.md). The server decides whether the
 * study opens (get_study, R1/R2). The page loads in the hardened WebView in the server's reader
 * mode; only the study itself may load there, every other link leaves the app. Until the page
 * paints, the opening screen covers it (the cover photo under a navy fade, the logo and the
 * title), then fades away. Reading time is reported per R3.
 * Once the server has opened it, the reading bar at the foot holds the bookmark toggle (task 3.3:
 * a bookmarked study stays in My Studies and keeps opening after it leaves Home, R2) and Write in
 * journal (task 3.2: a new entry linked to this study), within reach of the thumb.
 */
export function StudyReaderScreen() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const studyId = typeof id === 'string' ? id : '';
  const study = useStudy(studyId);
  const preview = useHomePreview(studyId);
  const focused = useIsFocused();
  const [pageStatus, setPageStatus] = useState<ReaderStatus['kind']>('loading');
  const title = study.data?.title ?? preview?.title ?? '';
  // One opening screen from the tap until the page paints, so it never restarts when the
  // server's answer arrives part-way through.
  const opening = !study.isError && (!study.data || pageStatus === 'loading');
  const coverUrl = study.data?.coverUrl ?? preview?.coverUrl ?? null;
  // The opening screen is the photo under navy, or the brand blue when there's no photo.
  const openingBackground = coverUrl ? colors.scrim : colors.brandPanel;
  // Full-screen reading (2026-12-04): only once the page shows and this screen is in front.
  const immersive = useImmersive(study.data !== undefined && pageStatus === 'ready' && focused);
  const hint = useFullScreenHint(immersive.hidden);
  const bars = useBarsMotion(immersive.hidden);
  const practice = usePracticeSection();
  // 6.1h: the 20 seconds in Practice, counted while it shows and the reader is in front.
  // Kept for the day the study is for this time (studies repeat yearly, R1a).
  const forDate = study.data?.date ?? null;
  usePracticeTimer(studyId, forDate, !opening && focused && practice.onScreen);
  const practiceRead = usePracticeRead(studyId, forDate);
  usePracticeWake(practiceRead, immersive.show);
  const didIt: Exclude<DidItState, 'done' | 'used'> = practiceRead.read
    ? 'awake'
    : !opening && practice.onScreen
      ? 'counting'
      : 'asleep';

  return (
    <View
      testID="study-reader-screen"
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {/* Our own header, so it can slide away with the reading bar (a native one can't). */}
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar hidden={immersive.hidden} animated hideTransitionAnimation="slide" />
      {/* The page fills the screen and never changes size (a resize would make it lay itself out
          again); the header and bar float over it and slide off for full-screen reading. */}
      <View style={StyleSheet.absoluteFill}>
        {study.data ? (
          <StudyPage
            study={study.data}
            onStatus={setPageStatus}
            onTap={immersive.toggle}
            onSection={practice.onSection}
          />
        ) : study.isError ? (
          <StudyError error={study.error} onRetry={() => void study.refetch()} />
        ) : null}
        {opening ? (
          <Animated.View
            style={StyleSheet.absoluteFill}
            // A fade is a state change, not movement, so it stays with Reduce Motion on.
            exiting={FadeOut.duration(260).reduceMotion(ReduceMotion.Never)}
          >
            <OpeningScreen
              title={title}
              scriptureRef={study.data?.scriptureRef ?? preview?.scriptureRef ?? null}
              coverUrl={coverUrl}
              background={openingBackground}
            />
          </Animated.View>
        ) : null}
      </View>
      <ReaderHeader
        title={opening ? '' : title}
        specialLabel={study.data?.specialLabel ?? null}
        dark={opening}
        darkBackground={openingBackground}
        hidden={immersive.hidden}
        motion={bars.header}
        onLayout={bars.measureHeader}
        onTouch={immersive.restartCountdown}
      />
      {study.data ? (
        <ReadingBar
          study={study.data}
          dark={opening}
          darkBackground={openingBackground}
          hidden={immersive.hidden}
          motion={bars.bar}
          onLayout={bars.measureBar}
          onTouch={immersive.restartCountdown}
          didIt={didIt}
          didItProgress={practiceRead.progress}
        />
      ) : null}
      {hint ? <FullScreenHint /> : null}
    </View>
  );
}

/** Whether the study's Practice section is on screen (task 6.1f), from the page's `section`
 * messages (SECTION_SCRIPT). */
function usePracticeSection() {
  const [onScreen, setOnScreen] = useState(false);
  const onSection = useCallback((practice: boolean) => setOnScreen(practice), []);
  return { onScreen, onSection };
}

/**
 * When the study's 20 seconds in Practice are reached while it's open (6.1h), the bars come back
 * so the person sees "I did it" wake, with one light tap of the haptics: their reading caused it.
 * A study that had its 20 seconds before this opening stays quiet.
 */
function usePracticeWake(practiceRead: { read: boolean; loaded: boolean }, showBars: () => void) {
  const before = useRef<boolean | null>(null);
  const { read, loaded } = practiceRead;
  useEffect(() => {
    if (!loaded) return;
    if (before.current === false && read) {
      showBars();
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    before.current = read;
  }, [read, loaded, showBars]);
}

/**
 * "I did it" in the bar (6.1h): asleep until the study's Practice section has had its 20 seconds,
 * counting while it's on screen, then awake; done once today's is done (one a day).
 */
type DidItState = 'asleep' | 'counting' | 'awake' | 'done' | 'used';

/**
 * The header and bar's slide (2026-12-04): up and down off the screen by their own height, on the
 * UI thread, with the iOS sheet curve; back the same way. With Reduce Motion they fade instead.
 */
function useBarsMotion(hidden: boolean) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const headerHeight = useSharedValue(0);
  const barHeight = useSharedValue(0);

  useEffect(() => {
    progress.set(
      withTiming(hidden ? 1 : 0, {
        duration: hidden ? BARS_HIDE_MS : BARS_SHOW_MS,
        easing: EASE_SHEET,
        // Reduce Motion keeps the fade (a state change); the slide is dropped below.
        reduceMotion: ReduceMotion.Never,
      }),
    );
  }, [hidden, progress]);

  const header = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - progress.get() }
      : { transform: [{ translateY: -progress.get() * (headerHeight.get() + 2) }] },
  );
  const bar = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - progress.get() }
      : { transform: [{ translateY: progress.get() * (barHeight.get() + 2) }] },
  );
  const measureHeader = useCallback(
    (event: LayoutChangeEvent) => headerHeight.set(event.nativeEvent.layout.height),
    [headerHeight],
  );
  const measureBar = useCallback(
    (event: LayoutChangeEvent) => barHeight.set(event.nativeEvent.layout.height),
    [barHeight],
  );
  return { header, bar, measureHeader, measureBar };
}

/** Props that take a sliding bar out of reach while it's off the screen. */
function offScreen(hidden: boolean) {
  return {
    pointerEvents: hidden ? ('none' as const) : ('auto' as const),
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden ? ('no-hide-descendants' as const) : ('auto' as const),
  };
}

/**
 * The status bar's height, kept when the status bar hides for full-screen reading (Android may
 * then report 0), so the header is the same height when it comes back.
 */
function useStableTopInset(): number {
  const { top } = useSafeAreaInsets();
  const [stable, setStable] = useState(top);
  if (top > stable) setStable(top);
  return Math.max(top, stable);
}

/**
 * The reader's header: back and the study's title. While the study opens it joins the dark
 * opening screen and leaves the title to it.
 */
function ReaderHeader({
  title,
  specialLabel,
  dark,
  darkBackground,
  hidden,
  motion,
  onLayout,
  onTouch,
}: {
  title: string;
  /** A special's label (6.1g): its name shows over the title. */
  specialLabel: string | null;
  dark: boolean;
  darkBackground: string;
  hidden: boolean;
  motion: ReturnType<typeof useBarsMotion>['header'];
  onLayout: (event: LayoutChangeEvent) => void;
  onTouch: () => void;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  const top = useStableTopInset();
  const tint = dark ? colors.onScrim : colors.link;
  return (
    <Animated.View
      testID="reader-header"
      {...offScreen(hidden)}
      onLayout={onLayout}
      onTouchStart={onTouch}
      style={[styles.header, motion]}
    >
      <Animated.View
        style={[
          styles.headerRow,
          {
            paddingTop: top,
            paddingHorizontal: spacing.xs,
            paddingBottom: spacing.xxs,
            gap: spacing.xs,
            backgroundColor: dark ? darkBackground : colors.background,
            borderBottomColor: dark ? darkBackground : colors.border,
            transitionProperty: ['backgroundColor', 'borderBottomColor'],
            transitionDuration: 260,
            transitionTimingFunction: CSS_EASE_OUT,
          },
        ]}
      >
        <Pressable
          testID="reader-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ pressed }) => [
            styles.centered,
            { width: minTouchTarget, height: minTouchTarget, opacity: pressed ? 0.5 : 1 },
          ]}
        >
          <Icon
            name={{ ios: 'chevron.left', android: 'arrow_back' }}
            size={22}
            weight="semibold"
            tintColor={tint}
            fallback={null}
          />
        </Pressable>
        {title ? (
          <View style={styles.headerTitle}>
            {specialLabel !== null ? (
              <Text
                testID="reader-special"
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={[typography.caption, { color: colors.textMuted }]}
              >
                {specialName(specialLabel)}
              </Text>
            ) : null}
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={[typography.heading, { color: colors.heading }]}
            >
              {title}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** The first times the bars go, how to bring them back (useFullScreenHint). */
function FullScreenHint() {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      testID="reader-fullscreen-hint"
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      entering={FadeInDown.duration(260).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(200)}
      style={[styles.hintWrap, { bottom: insets.bottom + spacing.xl }]}
    >
      <View
        style={[
          styles.hint,
          {
            gap: spacing.sm,
            borderRadius: radii.pill,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
            backgroundColor: withAlpha(colors.scrim, 0.86),
          },
        ]}
      >
        <Icon
          name={{ ios: 'hand.tap', android: 'touch_app' }}
          size={16}
          tintColor={colors.onScrim}
          fallback={null}
        />
        <Text style={[typography.caption, { color: colors.onScrim }]} maxFontSizeMultiplier={1.4}>
          Tap the page to show the buttons
        </Text>
      </View>
    </Animated.View>
  );
}

/**
 * The reading bar: the study's actions at the foot of the screen, where the thumb rests and
 * where they never crowd the title. It rises in once the server has opened the study, already
 * usable while the page loads: in the opening screen's dark colours then, turning to the theme's
 * as the page appears (the same 260 ms as the opening screen's fade).
 * Task 6.1f: three equal tiles in one row, each an icon over a short word (three labelled pills
 * don't fit a 360 dp phone): Journal, Bookmark and I did it, which wakes after 20 seconds in the
 * Practice section (6.1h).
 */
function ReadingBar({
  study,
  dark,
  darkBackground,
  hidden,
  motion,
  onLayout,
  onTouch,
  didIt,
  didItProgress,
}: {
  study: ReaderStudy;
  dark: boolean;
  darkBackground: string;
  hidden: boolean;
  motion: ReturnType<typeof useBarsMotion>['bar'];
  onLayout: (event: LayoutChangeEvent) => void;
  onTouch: () => void;
  /** Where the study's 20 seconds in Practice are; the bar adds whether today's is done. */
  didIt: Exclude<DidItState, 'done' | 'used'>;
  /** How far along the study's 20 seconds in Practice are, from 0 to 1. */
  didItProgress: number;
}) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [lockedHint, setLockedHint] = useState(0);
  // One a day (6.1h): asked once the study is open, since only the bar needs it.
  // "Done today" on the study it was for, greyed out on any other (6.1k).
  const didItState: DidItState = doneTodayFor(usePracticeStatus().data, study.id) ?? didIt;
  useEffect(() => {
    if (lockedHint === 0) return;
    const timer = setTimeout(() => setLockedHint(0), LOCKED_HINT_MS);
    return () => clearTimeout(timer);
  }, [lockedHint]);
  // Waking or finishing makes the explanation moot (React's "adjust state when a prop changes"
  // pattern). A greyed-out tile keeps it: its tap says today's is done (2026-12-15).
  if ((didItState === 'awake' || didItState === 'done') && lockedHint !== 0) setLockedHint(0);
  return (
    // The slide (outer) and the rise on arrival and colour change (inner) are separate layers.
    <Animated.View
      testID="reader-bar-dock"
      {...offScreen(hidden)}
      onLayout={onLayout}
      onTouchStart={onTouch}
      style={[styles.barDock, motion]}
    >
      {lockedHint !== 0 && !hidden ? <LockedHint key={lockedHint} state={didItState} /> : null}
      <Animated.View
        testID="reader-bar"
        entering={FadeInDown.duration(280).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}
        style={[
          styles.bar,
          {
            backgroundColor: dark ? darkBackground : colors.background,
            borderTopColor: dark ? withAlpha(colors.onScrim, 0.12) : colors.border,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.sm),
            gap: spacing.sm,
            transitionProperty: ['backgroundColor', 'borderTopColor'],
            transitionDuration: 260,
            transitionTimingFunction: CSS_EASE_OUT,
          },
        ]}
      >
        {/* Journal first, then Bookmark (human's choice, 2026-12-03), then I did it (6.1f). */}
        <JournalButton studyId={study.id} dark={dark} />
        <BookmarkButton study={study} dark={dark} onActivity={onTouch} />
        <DidItButton
          studyId={study.id}
          dark={dark}
          state={didItState}
          progress={didItProgress}
          onLocked={() => setLockedHint((n) => n + 1)}
        />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * A tile in the reading bar: the icon over a short word, all three the same width so the icons
 * line up in one row. Press feedback runs on the UI thread (a 200 ms settle).
 */
function BarButton({
  testID,
  label,
  hint,
  selected,
  hidden = false,
  disabled = false,
  faded = false,
  progress,
  onPress,
  background,
  icon,
  word,
  ink,
}: {
  testID: string;
  label: string;
  hint?: string;
  selected?: boolean;
  /** Holds the button's place, unseen and unreachable, until it can work. */
  hidden?: boolean;
  /** Seen but not usable (6.1h: "I did it" once today's is done). */
  disabled?: boolean;
  /** Greyed out as a whole (6.1k: "I did it" once today's went to another study). */
  faded?: boolean;
  /** A thin fill along the tile's foot, from 0 to 1 (6.1h: the 20 seconds in Practice). */
  progress?: number;
  onPress: () => void;
  background: string;
  icon: ReactNode;
  word: string;
  ink: string;
}) {
  const { colors, minTouchTarget, radii, spacing, typography } = useTheme();
  const reduceMotion = useReducedMotion();
  const state =
    selected === undefined && !disabled
      ? undefined
      : { ...(selected === undefined ? {} : { selected }), ...(disabled ? { disabled } : {}) };
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={state}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      disabled={hidden || disabled}
      onPress={onPress}
      pressRetentionOffset={16}
      style={[styles.tileSlot, hidden ? styles.invisible : null]}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.barButton,
            {
              minHeight: minTouchTarget + spacing.md,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.xs,
              paddingVertical: spacing.sm,
              gap: spacing.xxs,
              backgroundColor: background,
              transform: [{ scale: pressed && !reduceMotion ? 0.97 : 1 }],
              opacity: faded ? 0.45 : pressed ? 0.88 : 1,
              transitionProperty: ['transform', 'opacity', 'backgroundColor'],
              transitionDuration: 200,
              transitionTimingFunction: CSS_EASE_OUT,
            },
          ]}
        >
          <View style={styles.tileIcon}>{icon}</View>
          <Text
            style={[typography.label, styles.tileWord, { color: ink }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            maxFontSizeMultiplier={1.3}
          >
            {word}
          </Text>
          {progress !== undefined && progress > 0 ? (
            // Out of the flow and childless, so animating its width re-lays out nothing else.
            <View
              testID={`${testID}-progress`}
              pointerEvents="none"
              style={[
                styles.tileProgress,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: colors.accent,
                  transitionProperty: 'width',
                  transitionDuration: 1000,
                  transitionTimingFunction: 'linear',
                },
              ]}
            />
          ) : null}
        </Animated.View>
      )}
    </Pressable>
  );
}

/**
 * The bookmark toggle (task 3.3). Its state comes from My Studies (my_library), so the two always
 * agree; it holds its place unseen until that has loaded. Removing the last thing that keeps an
 * older study in My Studies would close it for good, so that asks first.
 */
function BookmarkButton({
  study,
  dark,
  onActivity,
}: {
  study: ReaderStudy;
  dark: boolean;
  /** Restarts full-screen reading's 5 s, so the bar stays to show what changed. */
  onActivity: () => void;
}) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const library = useMyLibrary();
  const home = useHomePages();
  const specials = useHomeSpecials();
  const setBookmark = useSetBookmark();
  const { confirm, dialog } = useConfirm();
  const loaded = library.data !== undefined;
  const item = library.data?.find((s) => s.id === study.id);
  const bookmarked = item?.bookmarked ?? false;

  const save = (next: boolean) =>
    setBookmark.mutate(
      { study, bookmarked: next },
      {
        onError: (error) =>
          confirm({
            title: next ? 'Study not saved' : 'Study still saved',
            message: bookmarkErrorMessage(error),
            confirmLabel: 'OK',
            cancelLabel: null,
            icon: BOOKMARK_ICON,
          }),
        onSettled: onActivity,
      },
    );

  const onPress = () => {
    if (!bookmarked) return save(true);
    // Still on Home: a daily study among the three days, a special among the open ones (6.1g).
    const inWindow =
      study.specialLabel === null
        ? (home.data?.some((page) => page.date === study.date) ?? false)
        : (specials.data?.open.some((special) => special.id === study.id) ?? false);
    if (inWindow || (item && keptWithoutBookmark(item))) return save(false);
    confirm({
      title: 'Remove from Saved?',
      message:
        'This study is no longer on Home. Once you remove it from Saved, it leaves My Studies and won’t open again.',
      confirmLabel: 'Remove',
      cancelLabel: 'Keep',
      destructive: true,
      icon: BOOKMARK_ICON,
      // The 5 s ran on while the dialog was open; the choice starts them again.
      onCancel: onActivity,
      onConfirm: () => {
        onActivity();
        save(false);
      },
    });
  };

  // Set: a warm orange wash, with the darker text orange that passes on light themes. Over the
  // dark opening screen: cream, or the bright brand orange once set.
  const tint = dark
    ? bookmarked
      ? colors.accent
      : colors.onScrim
    : bookmarked
      ? colors.textAccent
      : colors.link;
  const wash = dark
    ? withAlpha(colors.onScrim, 0.14)
    : bookmarked
      ? withAlpha(colors.accent, 0.18)
      : colors.surface;
  return (
    <>
      {dialog}
      <BarButton
        testID="reader-bookmark"
        label={bookmarked ? 'Remove from Saved' : 'Save this study'}
        hint={bookmarked ? undefined : 'Keeps it in My Studies, in your Journal'}
        selected={bookmarked}
        hidden={!loaded}
        onPress={onPress}
        background={wash}
        ink={tint}
        word={bookmarked ? 'Saved' : 'Save'}
        icon={
          <Animated.View
            key={bookmarked ? 'on' : 'off'}
            entering={reduceMotion || !loaded ? undefined : ICON_CATCH}
          >
            <Icon
              testID={bookmarked ? 'reader-bookmark-on' : 'reader-bookmark-off'}
              name={
                bookmarked
                  ? { ios: 'bookmark.fill', android: 'bookmark_added' }
                  : { ios: 'bookmark', android: 'bookmark_add' }
              }
              size={22}
              tintColor={tint}
              fallback={null}
            />
          </Animated.View>
        }
      />
    </>
  );
}

const BOOKMARK_ICON = { ios: 'bookmark', android: 'bookmark' } as const;
/** The tick on "Done today" (6.1k). */
const TICK = { ios: 'checkmark', android: 'check' } as const;

/** Opens a new journal entry about this study (task 3.2): the bar's main action. */
function JournalButton({ studyId, dark }: { studyId: string; dark: boolean }) {
  const { colors } = useTheme();
  // Over the dark opening screen a cream tile; then the theme's primary.
  const ink = dark ? colors.scrim : colors.onPrimary;
  const router = useRouter();
  return (
    <BarButton
      testID="reader-journal"
      label="Write a journal entry about this study"
      onPress={() => router.push({ pathname: '/journal/[id]', params: { id: 'new', studyId } })}
      background={dark ? colors.onScrim : colors.primary}
      ink={ink}
      word="Journal"
      icon={
        <Icon
          name={{ ios: 'square.and.pencil', android: 'edit_note' }}
          size={22}
          tintColor={ink}
          fallback={null}
        />
      }
    />
  );
}

/**
 * "I did it" (task 6.1f, R13; 6.1h): asleep (dimmed) until the study's Practice section has had
 * its 20 seconds, a thin orange fill counting them while it shows, a padlock for its mark (6.1n);
 * then the brand orange, the padlock bursting into the bolt. Awake, it opens the sheet; asleep, a tap says how to wake it, so it stays pressable
 * (and its hint says so to a screen reader; a disabled state would stop the tap). Once today's is
 * done (one a day) it can't be used: on the study it was for it says "Done today" with a tick; on
 * any other it keeps "I did it", greyed out (6.1k), and a tap says today's is done (2026-12-15). The server can't see the screen, so the
 * 20 seconds are the app's alone; the one a day is the server's (R13).
 */
function DidItButton({
  studyId,
  dark,
  state,
  progress,
  onLocked,
}: {
  studyId: string;
  dark: boolean;
  state: DidItState;
  progress: number;
  onLocked: () => void;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const awake = state === 'awake';
  const done = state === 'done';
  const used = state === 'used';
  const ink = awake
    ? colors.onAccent
    : done
      ? dark
        ? colors.onScrim
        : colors.link
      : dark
        ? withAlpha(colors.onScrim, 0.7)
        : colors.textMuted;
  const background = awake
    ? colors.accent
    : dark
      ? withAlpha(colors.onScrim, 0.14)
      : colors.surface;
  return (
    <BarButton
      testID="reader-did-it"
      label={done ? 'Done today' : 'Did it'}
      hint={
        done
          ? 'You did it for this study today. You can share your next one tomorrow.'
          : used
            ? 'You’ve said you did it today for another study. You can share your next one tomorrow.'
            : awake
              ? 'Tell your groups how you put this study into practice'
              : 'Unlocks after 20 seconds in the Practice section'
      }
      // Greyed out stays pressable, so a tap can say why (2026-12-15); its hint says it to a
      // screen reader, as asleep.
      disabled={done}
      faded={used}
      progress={awake || done || used ? undefined : progress}
      onPress={() =>
        awake
          ? router.push({ pathname: '/study/did-it/[id]', params: { id: studyId } })
          : onLocked()
      }
      background={background}
      ink={ink}
      word={done ? 'Done today' : 'Did it'}
      icon={
        // The state's testID sits on this plain wrapper: the mark itself is hidden from
        // accessibility (the tile's label speaks for it), and Maestro can't see hidden views.
        <View
          testID={`reader-did-it-${state}`}
          style={awake || done || used ? null : styles.asleep}
        >
          {done ? (
            <Icon
              testID="reader-did-it-tick"
              name={TICK}
              size={20}
              tintColor={ink}
              fallback={null}
            />
          ) : (
            <PracticeMark
              size={18}
              color={ink}
              lit={awake}
              locked={state === 'asleep' || state === 'counting'}
            />
          )}
        </View>
      }
    />
  );
}

/**
 * Above the bar for a moment when "I did it" is tapped asleep (how to wake it) or greyed out
 * (today's is done: the human's request, 2026-12-15).
 */
function LockedHint({ state }: { state: DidItState }) {
  const { colors, spacing, radii, typography } = useTheme();
  const counting = state === 'counting';
  const used = state === 'used';
  return (
    <Animated.View
      testID={used ? 'reader-did-it-practiced' : 'reader-did-it-locked'}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      entering={FadeInDown.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(180)}
      style={[styles.lockedWrap, { marginBottom: spacing.sm }]}
    >
      <View
        style={[
          styles.hint,
          {
            gap: spacing.sm,
            borderRadius: radii.pill,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
            backgroundColor: withAlpha(colors.scrim, 0.9),
          },
        ]}
      >
        <Icon
          name={
            used
              ? TICK
              : counting
                ? { ios: 'hourglass', android: 'hourglass_top' }
                : { ios: 'arrow.down', android: 'arrow_downward' }
          }
          size={16}
          tintColor={colors.onScrim}
          fallback={null}
        />
        <Text style={[typography.caption, { color: colors.onScrim }]} maxFontSizeMultiplier={1.4}>
          {used
            ? PRACTICED_TODAY
            : counting
              ? 'Stay with Practice a little longer to say you did it'
              : 'Scroll down to Practice to say you did it'}
        </Text>
      </View>
    </Animated.View>
  );
}

function StudyPage({
  study,
  onStatus,
  onTap,
  onSection,
}: {
  study: ReaderStudy;
  /** Tells the screen when the page has painted (or failed), so the opening screen can leave. */
  onStatus: (kind: ReaderStatus['kind']) => void;
  /** The reader tapped the page itself (TAP_SCRIPT): show or hide the bars. */
  onTap: () => void;
  /** Whether the Practice section is on screen (SECTION_SCRIPT, task 6.1f). */
  onSection: (practice: boolean) => void;
}) {
  const { colors } = useTheme();
  const { client } = useAuth();
  const focused = useIsFocused();
  const [status, dispatch] = useReducer(readerStatus, { kind: 'loading' } as ReaderStatus);
  const [attempt, setAttempt] = useState(0);
  const injectedEarly = useRef(false);
  const webView = useRef<ComponentRef<typeof WebView>>(null);
  useEffect(() => onStatus(status.kind), [onStatus, status.kind]);

  const queryClient = useQueryClient();
  const offerReminder = useMarkReminderOfferDue();
  const streakRefreshed = useRef(false);
  const report = useCallback(
    (seconds: number) => {
      recordStudyView(client, study.id, seconds)
        .then(({ completed }) => {
          // R4: the first completed report may grow the streak; Home's chip refetches it.
          if (!completed || streakRefreshed.current) return;
          streakRefreshed.current = true;
          void queryClient.invalidateQueries({ queryKey: streakKeys.all });
          // R5: and adds the user to their groups' "read today".
          void queryClient.invalidateQueries({ queryKey: groupsKeys.allToday() });
          // R9: a finished study is when Home may offer the daily reminder (once).
          offerReminder();
        })
        // A lost report only delays completion; the next one counts again.
        .catch(() => undefined);
    },
    [client, offerReminder, queryClient, study.id],
  );
  useViewTracking({ active: status.kind === 'ready' && focused, onReport: report });

  function onShouldStartLoadWithRequest(request: ShouldStartLoadRequest): boolean {
    const decision = decideNavigation(study.studyUrl, request);
    if (decision.action === 'load') return true;
    if (decision.action === 'open-external') {
      Linking.openURL(decision.url).catch(() => undefined);
    }
    return false;
  }

  function retry() {
    injectedEarly.current = false;
    onSection(false);
    dispatch({ type: 'retry' });
    setAttempt((n) => n + 1);
  }

  return (
    <View style={styles.fill}>
      {status.kind === 'error' ? null : (
        <WebView
          key={attempt}
          testID="study-reader-webview"
          ref={webView}
          {...READER_WEBVIEW_PROPS}
          source={{ uri: study.pageUrl }}
          onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
          // Android doesn't always run document-start scripts: inject at three points.
          injectedJavaScriptBeforeContentLoaded={READER_SCRIPTS}
          injectedJavaScript={READER_SCRIPTS}
          onLoadProgress={({ nativeEvent }) => {
            if (!injectedEarly.current && nativeEvent.progress >= 0.3) {
              injectedEarly.current = true;
              webView.current?.injectJavaScript(READER_SCRIPTS);
            }
          }}
          onMessage={({ nativeEvent }) => {
            // Only the study page may speak; an error page or another site is ignored. (Android
            // names the sender by its origin alone; isMessageFromStudy allows for that.)
            if (!isMessageFromStudy(study.studyUrl, nativeEvent.url)) return;
            const message = parseReaderMessage(nativeEvent.data);
            if (message?.type === 'content') dispatch({ type: 'content' });
            if (message?.type === 'tap') onTap();
            if (message?.type === 'section') onSection(message.practice);
          }}
          onLoadEnd={() => dispatch({ type: 'load-end' })}
          onError={({ nativeEvent }) =>
            dispatch({ type: 'error', error: classifyLoadError(nativeEvent) })
          }
          onHttpError={() => dispatch({ type: 'error', error: 'failed' })}
          // Our own state replaces the platform's error page (which shows the raw URL).
          renderError={() => <View />}
          style={[styles.fill, { backgroundColor: colors.background }]}
        />
      )}
      {status.kind === 'error' ? (
        <Message
          testID="study-reader-error"
          title={status.error === 'offline' ? 'You’re offline' : 'The study didn’t load'}
          text={
            status.error === 'offline'
              ? 'Connect to the internet, then try again.'
              : 'Something went wrong while loading the page. Try again.'
          }
          action={{ testID: 'study-reader-retry', label: 'Try again', onPress: retry }}
        />
      ) : null}
    </View>
  );
}

/**
 * The opening screen (SPEC §7: the cover stands in for the page while it loads). The cover photo
 * fills the screen under a deep navy fade, with the logo, the title and a travelling line in the
 * middle; without a cover, the brand blue. Cream on the fade keeps at least 7:1, as on Home.
 */
function OpeningScreen({
  title,
  scriptureRef,
  coverUrl,
  background,
}: {
  title: string;
  scriptureRef: string | null;
  coverUrl: string | null;
  background: string;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <View
      testID="study-reader-loading"
      accessible
      accessibilityLabel="Opening the study"
      style={[styles.fill, { backgroundColor: background }]}
    >
      <StatusBar style="light" />
      {coverUrl ? (
        <>
          <Image
            testID="study-reader-cover"
            source={{ uri: coverUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={reduceMotion ? 0 : 200}
            accessibilityIgnoresInvertColors
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundImage: openingFade(colors.scrim) }]}
          />
        </>
      ) : null}
      <View style={[styles.fill, styles.centered, { padding: spacing.xl }]}>
        <Animated.View entering={reduceMotion ? undefined : LOGO_ENTER}>
          <Image
            testID="study-reader-logo"
            source={APP_LOGO}
            style={[
              styles.logo,
              { borderRadius: radii.xl },
              // Over a photo a faint edge sets the logo apart; on the plain brand blue the tile's
              // brighter blue already stands out.
              coverUrl
                ? {
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(colors.onScrim, 0.22),
                  }
                : null,
            ]}
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.delay(90).duration(360).easing(EASE_OUT)}
          style={[styles.centered, { marginTop: spacing.xl, gap: spacing.xs }]}
        >
          {title ? (
            <Text
              style={[typography.title, styles.centeredText, { color: colors.onScrim }]}
              numberOfLines={3}
              maxFontSizeMultiplier={1.4}
            >
              {title}
            </Text>
          ) : null}
          {scriptureRef ? (
            <Text
              style={[typography.label, styles.centeredText, { color: colors.onScrim }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
            >
              {scriptureRef}
            </Text>
          ) : null}
        </Animated.View>
        <View style={{ marginTop: spacing.xl }}>
          <OpeningLine />
        </View>
      </View>
    </View>
  );
}

/**
 * The opening screen's fade: nearly solid under the header (so the two read as one), lighter
 * where the photo shows, and at least 0.78 navy behind the title (cream on it is about 7.6:1).
 */
function openingFade(scrim: string): string {
  return (
    `linear-gradient(to bottom, ${withAlpha(scrim, 0.96)} 0%, ${withAlpha(scrim, 0.7)} 22%, ` +
    `${withAlpha(scrim, 0.8)} 45%, ${withAlpha(scrim, 0.82)} 70%, ${withAlpha(scrim, 0.94)} 100%)`
  );
}

/**
 * The opening line, the loading indicator: it moves only while the study is loading and stops
 * when the screen goes. With Reduce Motion it stands still and the words do the work.
 */
function OpeningLine() {
  const { colors, radii, spacing, typography } = useTheme();
  const reduceMotion = useReducedMotion();
  const travel = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    travel.set(withRepeat(withTiming(1, { duration: 1300, easing: EASE_IN_OUT }), -1, false));
    return () => cancelAnimation(travel);
  }, [reduceMotion, travel]);

  const segment = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: reduceMotion
          ? (LINE_WIDTH - LINE_SEGMENT) / 2
          : -LINE_SEGMENT + travel.get() * (LINE_WIDTH + LINE_SEGMENT),
      },
    ],
  }));

  return (
    <View style={[styles.centered, { gap: spacing.md }]}>
      <View
        style={[
          styles.lineTrack,
          { borderRadius: radii.pill, backgroundColor: withAlpha(colors.onScrim, 0.2) },
        ]}
      >
        <Animated.View
          style={[
            styles.lineSegment,
            { borderRadius: radii.pill, backgroundColor: colors.accent },
            segment,
          ]}
        />
      </View>
      <Text style={[typography.caption, { color: colors.onScrim }]} maxFontSizeMultiplier={1.4}>
        Opening the study…
      </Text>
    </View>
  );
}

function StudyError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const router = useRouter();
  const notAccessible =
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    error.message === 'STUDY_NOT_ACCESSIBLE';
  return (
    <Message
      testID="study-reader-unavailable"
      title={
        notAccessible
          ? 'Not available'
          : isOfflineError(error)
            ? 'You’re offline'
            : 'Something went wrong'
      }
      text={studyErrorMessage(error)}
      action={
        notAccessible
          ? { testID: 'study-reader-back', label: 'Back to Home', onPress: () => router.back() }
          : { testID: 'study-reader-retry', label: 'Try again', onPress: onRetry }
      }
    />
  );
}

function Message({
  testID,
  title,
  text,
  action,
}: {
  testID: string;
  title: string;
  text: string;
  action: { testID: string; label: string; onPress: () => void };
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.fill,
        styles.centered,
        { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.md },
      ]}
    >
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
        {title}
      </Text>
      <Text style={[typography.body, styles.centeredText, { color: colors.textMuted }]}>
        {text}
      </Text>
      <Button
        testID={action.testID}
        variant="secondary"
        label={action.label}
        onPress={action.onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center', maxWidth: 360 },
  invisible: { opacity: 0 },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
  lineTrack: { width: LINE_WIDTH, height: 3, overflow: 'hidden' },
  lineSegment: { width: LINE_SEGMENT, height: 3 },
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { flex: 1, paddingRight: 12 },
  barDock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hintWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  hint: { flexDirection: 'row', alignItems: 'center' },
  tileSlot: { flex: 1 },
  barButton: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileIcon: { height: 24, alignItems: 'center', justifyContent: 'center' },
  tileProgress: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  tileWord: { textAlign: 'center', alignSelf: 'stretch' },
  asleep: { opacity: 0.6 },
  lockedWrap: { position: 'absolute', left: 0, right: 0, bottom: '100%', alignItems: 'center' },
});
