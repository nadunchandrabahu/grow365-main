import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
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

import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { homeKeys, type HomePage, useHomePages } from '@/features/home/api/homeStudies';
import { keptWithoutBookmark, useMyLibrary, useSetBookmark } from '@/features/library/api/library';
import { useMarkReminderOfferDue } from '@/features/notifications/api/reminderOffer';
import { recordStudyView, type ReaderStudy, useStudy } from '@/features/reader/api/study';
import { useViewTracking } from '@/features/reader/hooks/useViewTracking';
import { parseReaderMessage } from '@/features/reader/lib/messages';
import { decideNavigation } from '@/features/reader/lib/navigation';
import { streakKeys } from '@/features/streak/api/streak';
import { FIRST_CONTENT_SCRIPT } from '@/features/reader/lib/pageScripts';
import {
  classifyLoadError,
  type ReaderStatus,
  readerStatus,
} from '@/features/reader/lib/readerStatus';
import { READER_WEBVIEW_PROPS } from '@/features/reader/lib/webviewProps';
import { bookmarkErrorMessage, isOfflineError, studyErrorMessage } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

const APP_LOGO = require('../../../../assets/images/placeholder/icon.png') as number;
const LOGO_SIZE = 88;
/** The opening line: a short orange segment travelling along a faint track. */
const LINE_WIDTH = 132;
const LINE_SEGMENT = 44;

const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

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
  const pages = queryClient.getQueryData<HomePage[]>(
    homeKeys.studies(session?.user.id ?? 'signed-out'),
  );
  const study = pages?.find((page) => page.study?.id === studyId)?.study;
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
  const { colors, typography } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const studyId = typeof id === 'string' ? id : '';
  const study = useStudy(studyId);
  const preview = useHomePreview(studyId);
  const [pageStatus, setPageStatus] = useState<ReaderStatus['kind']>('loading');
  const title = study.data?.title ?? preview?.title ?? '';
  // One opening screen from the tap until the page paints, so it never restarts when the
  // server's answer arrives part-way through.
  const opening = !study.isError && (!study.data || pageStatus === 'loading');
  const coverUrl = study.data?.coverUrl ?? preview?.coverUrl ?? null;
  // The opening screen is the photo under navy, or the brand blue when there's no photo.
  const openingBackground = coverUrl ? colors.scrim : colors.brandPanel;

  return (
    <View
      testID="study-reader-screen"
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          // While opening, the header joins the dark opening screen and leaves the title to it.
          headerTitle: opening ? '' : title,
          headerTitleStyle: { fontFamily: typography.heading.fontFamily, color: colors.heading },
          headerTintColor: opening ? colors.onScrim : colors.link,
          headerStyle: { backgroundColor: opening ? openingBackground : colors.background },
        }}
      />
      <View style={styles.fill}>
        {study.data ? (
          <StudyPage study={study.data} onStatus={setPageStatus} />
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
      {study.data ? (
        <ReadingBar study={study.data} dark={opening} darkBackground={openingBackground} />
      ) : (
        <BottomInset />
      )}
    </View>
  );
}

/** Keeps the content clear of the home indicator when there's no reading bar. */
function BottomInset() {
  const insets = useSafeAreaInsets();
  return <View style={{ height: insets.bottom }} />;
}

/**
 * The reading bar: the study's two actions at the foot of the screen, where the thumb rests and
 * where they never crowd the title. It rises in once the server has opened the study, already
 * usable while the page loads: in the opening screen's dark colours then, turning to the theme's
 * as the page appears (the same 260 ms as the opening screen's fade).
 */
function ReadingBar({
  study,
  dark,
  darkBackground,
}: {
  study: ReaderStudy;
  dark: boolean;
  darkBackground: string;
}) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      testID="reader-bar"
      entering={FadeInDown.duration(280).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}
      style={[
        styles.bar,
        {
          backgroundColor: dark ? darkBackground : colors.background,
          borderTopColor: dark ? withAlpha(colors.onScrim, 0.12) : colors.border,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: Math.max(insets.bottom, spacing.md),
          gap: spacing.md,
          transitionProperty: ['backgroundColor', 'borderTopColor'],
          transitionDuration: 260,
          transitionTimingFunction: CSS_EASE_OUT,
        },
      ]}
    >
      {/* Write in journal first, Bookmark on the right (human's choice, 2026-12-03). */}
      <JournalButton studyId={study.id} dark={dark} />
      <BookmarkButton study={study} dark={dark} />
    </Animated.View>
  );
}

/** A pill in the reading bar, with press feedback on the UI thread (a 200 ms settle). */
function BarButton({
  testID,
  label,
  hint,
  selected,
  hidden = false,
  onPress,
  background,
  grow,
  children,
}: {
  testID: string;
  label: string;
  hint?: string;
  selected?: boolean;
  /** Holds the button's place, unseen and unreachable, until it can work. */
  hidden?: boolean;
  onPress: () => void;
  background: string;
  grow: number;
  children: ReactNode;
}) {
  const { minTouchTarget, radii, spacing } = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      disabled={hidden}
      onPress={onPress}
      pressRetentionOffset={16}
      style={[{ flexGrow: grow, flexBasis: 0 }, hidden ? styles.invisible : null]}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.barButton,
            {
              minHeight: minTouchTarget,
              borderRadius: radii.pill,
              paddingHorizontal: spacing.lg,
              gap: spacing.sm,
              backgroundColor: background,
              transform: [{ scale: pressed && !reduceMotion ? 0.97 : 1 }],
              opacity: pressed ? 0.88 : 1,
              transitionProperty: ['transform', 'opacity', 'backgroundColor'],
              transitionDuration: 200,
              transitionTimingFunction: CSS_EASE_OUT,
            },
          ]}
        >
          {children}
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
function BookmarkButton({ study, dark }: { study: ReaderStudy; dark: boolean }) {
  const { colors, typography } = useTheme();
  const reduceMotion = useReducedMotion();
  const library = useMyLibrary();
  const home = useHomePages();
  const setBookmark = useSetBookmark();
  const loaded = library.data !== undefined;
  const item = library.data?.find((s) => s.id === study.id);
  const bookmarked = item?.bookmarked ?? false;

  const save = (next: boolean) =>
    setBookmark.mutate(
      { study, bookmarked: next },
      {
        onError: (error) => Alert.alert('Bookmark not changed', bookmarkErrorMessage(error)),
      },
    );

  const onPress = () => {
    if (!bookmarked) return save(true);
    const inWindow = home.data?.some((page) => page.date === study.date) ?? false;
    if (inWindow || (item && keptWithoutBookmark(item))) return save(false);
    Alert.alert(
      'Remove bookmark?',
      'This study is no longer on Home. Without the bookmark it leaves My Studies and won’t open again.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => save(false) },
      ],
    );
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
    <BarButton
      testID="reader-bookmark"
      label={bookmarked ? 'Remove bookmark' : 'Bookmark this study'}
      hint={bookmarked ? undefined : 'Keeps it in My Studies, in your Journal'}
      selected={bookmarked}
      hidden={!loaded}
      onPress={onPress}
      background={wash}
      grow={1}
    >
      <Animated.View
        key={bookmarked ? 'on' : 'off'}
        entering={reduceMotion || !loaded ? undefined : ICON_CATCH}
      >
        <SymbolView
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
      <Text
        style={[typography.label, { color: tint }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
      >
        {bookmarked ? 'Bookmarked' : 'Bookmark'}
      </Text>
    </BarButton>
  );
}

/** Opens a new journal entry about this study (task 3.2): the bar's main action. */
function JournalButton({ studyId, dark }: { studyId: string; dark: boolean }) {
  const { colors, typography } = useTheme();
  // Over the dark opening screen a cream pill; then the theme's primary.
  const ink = dark ? colors.scrim : colors.onPrimary;
  const router = useRouter();
  return (
    <BarButton
      testID="reader-journal"
      label="Write a journal entry about this study"
      onPress={() => router.push({ pathname: '/journal/[id]', params: { id: 'new', studyId } })}
      background={dark ? colors.onScrim : colors.primary}
      grow={1.35}
    >
      <SymbolView
        name={{ ios: 'square.and.pencil', android: 'edit_note' }}
        size={22}
        tintColor={ink}
        fallback={null}
      />
      <Text
        style={[typography.label, { color: ink }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
      >
        Write in journal
      </Text>
    </BarButton>
  );
}

function StudyPage({
  study,
  onStatus,
}: {
  study: ReaderStudy;
  /** Tells the screen when the page has painted (or failed), so the opening screen can leave. */
  onStatus: (kind: ReaderStatus['kind']) => void;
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
          injectedJavaScriptBeforeContentLoaded={FIRST_CONTENT_SCRIPT}
          injectedJavaScript={FIRST_CONTENT_SCRIPT}
          onLoadProgress={({ nativeEvent }) => {
            if (!injectedEarly.current && nativeEvent.progress >= 0.3) {
              injectedEarly.current = true;
              webView.current?.injectJavaScript(FIRST_CONTENT_SCRIPT);
            }
          }}
          onMessage={({ nativeEvent }) => {
            // Only the study page may speak; an error page or another site is ignored.
            if (decideNavigation(study.studyUrl, { url: nativeEvent.url }).action !== 'load')
              return;
            if (parseReaderMessage(nativeEvent.data)?.type === 'content') {
              dispatch({ type: 'content' });
            }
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
              // Over a photo a faint edge sets the logo apart; on the brand blue it would only
              // outline an empty square, since the logo's own ground is that blue.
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
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
