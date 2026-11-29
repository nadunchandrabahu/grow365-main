import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { Button } from '@/components/form/Button';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { homeKeys, type HomePage } from '@/features/home/api/homeStudies';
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
import { isOfflineError, studyErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/** What Home already knows about the study, so the header and cover show at once. */
type Preview = { title: string; coverUrl: string | null };

function useHomePreview(studyId: string): Preview | null {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const pages = queryClient.getQueryData<HomePage[]>(
    homeKeys.studies(session?.user.id ?? 'signed-out'),
  );
  const study = pages?.find((page) => page.study?.id === studyId)?.study;
  return study ? { title: study.title, coverUrl: study.coverUrl } : null;
}

/**
 * The study reader (task 2.5, SPEC §7, .claude/rules/reader.md). The server decides whether the
 * study opens (get_study, R1/R2). The page loads in the hardened WebView in the server's reader
 * mode; only the study itself may load there, every other link leaves the app. The cover stays
 * up until the page paints, then fades away. Reading time is reported per R3.
 * The header's Journal button (task 3.2) opens a new entry linked to this study once the server
 * has opened it; the bookmark toggle joins with 3.3.
 */
export function StudyReaderScreen() {
  const { colors, typography } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const studyId = typeof id === 'string' ? id : '';
  const study = useStudy(studyId);
  const preview = useHomePreview(studyId);
  const title = study.data?.title ?? preview?.title ?? '';

  return (
    <SafeAreaView
      testID="study-reader-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          headerTitle: title,
          headerTitleStyle: { fontFamily: typography.heading.fontFamily, color: colors.heading },
          headerRight: study.data ? () => <JournalButton studyId={studyId} /> : undefined,
        }}
      />
      {study.data ? (
        <StudyPage study={study.data} />
      ) : study.isError ? (
        <StudyError error={study.error} onRetry={() => void study.refetch()} />
      ) : (
        <CoverSkeleton coverUrl={preview?.coverUrl ?? null} />
      )}
    </SafeAreaView>
  );
}

/** Opens a new journal entry about this study (task 3.2). */
function JournalButton({ studyId }: { studyId: string }) {
  const { colors, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID="reader-journal"
      accessibilityRole="button"
      accessibilityLabel="Write a journal entry about this study"
      hitSlop={8}
      onPress={() => router.push({ pathname: '/journal/[id]', params: { id: 'new', studyId } })}
      style={({ pressed }) => ({
        minWidth: minTouchTarget,
        minHeight: minTouchTarget,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={[typography.label, { color: colors.link }]}>Journal</Text>
    </Pressable>
  );
}

function StudyPage({ study }: { study: ReaderStudy }) {
  const { colors } = useTheme();
  const { client } = useAuth();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const [status, dispatch] = useReducer(readerStatus, { kind: 'loading' } as ReaderStatus);
  const [attempt, setAttempt] = useState(0);
  const injectedEarly = useRef(false);
  const webView = useRef<ComponentRef<typeof WebView>>(null);

  const queryClient = useQueryClient();
  const streakRefreshed = useRef(false);
  const report = useCallback(
    (seconds: number) => {
      recordStudyView(client, study.id, seconds)
        .then(({ completed }) => {
          // R4: the first completed report may grow the streak; Home's chip refetches it.
          if (!completed || streakRefreshed.current) return;
          streakRefreshed.current = true;
          void queryClient.invalidateQueries({ queryKey: streakKeys.all });
        })
        // A lost report only delays completion; the next one counts again.
        .catch(() => undefined);
    },
    [client, queryClient, study.id],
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
      {status.kind === 'loading' ? (
        <Animated.View
          style={StyleSheet.absoluteFill}
          exiting={FadeOut.duration(reduceMotion ? 0 : 200).reduceMotion(ReduceMotion.System)}
        >
          <CoverSkeleton coverUrl={study.coverUrl} />
        </Animated.View>
      ) : null}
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

/** The cover stands in for the page while it loads (SPEC §7). */
function CoverSkeleton({ coverUrl }: { coverUrl: string | null }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      testID="study-reader-loading"
      accessible
      accessibilityLabel="Opening the study"
      style={[
        styles.fill,
        styles.centered,
        { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg },
      ]}
    >
      <View
        style={[
          styles.cover,
          { borderRadius: radii.lg, backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {coverUrl ? (
          <Image
            testID="study-reader-cover"
            source={{ uri: coverUrl }}
            style={styles.fill}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={[styles.fill, styles.centered, { gap: spacing.sm }]}>
            <View style={[styles.accentBar, { backgroundColor: colors.accent }]} />
            <Text style={[typography.heading, { color: colors.heading }]}>Grow365</Text>
          </View>
        )}
      </View>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <ActivityIndicator color={colors.icon} />
        <Text style={[typography.body, { color: colors.textMuted }]}>Opening the study…</Text>
      </View>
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
  row: { flexDirection: 'row', alignItems: 'center' },
  cover: {
    width: '72%',
    maxWidth: 320,
    aspectRatio: 3 / 4,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  accentBar: { width: 40, height: 4, borderRadius: 2 },
});
