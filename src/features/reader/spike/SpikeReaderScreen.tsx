import { useRouter } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { parseReaderMessage } from '@/features/reader/lib/messages';
import { decideNavigation, isMessageFromStudy } from '@/features/reader/lib/navigation';
import { READER_WEBVIEW_PROPS } from '@/features/reader/lib/webviewProps';
import { useTheme } from '@/theme';

import { METRICS_SCRIPT, TOUCH_FIX_SCRIPT } from './metricsScript';

/**
 * SPIKE 0.7 (throwaway). Loads the sample study in Adobe's normal page mode or its static mode,
 * with the reader's safety settings, and shows measurements for the findings table.
 * Deleted once the mode is chosen; the real reader is task 2.5.
 */

export const SAMPLE_STUDY_URL = 'https://new.express.adobe.com/webpage/elcHmRtsp0EJh';

type Mode = 'page' | 'static';

type Measurements = {
  loadMs: number | null;
  firstContentMs: number | null;
  largestContentMs: number | null;
  transferBytes: number | null;
  resourceCount: number | null;
  scrollDepth: number | null;
  lastLink: string | null;
};

const EMPTY: Measurements = {
  loadMs: null,
  firstContentMs: null,
  largestContentMs: null,
  transferBytes: null,
  resourceCount: null,
  scrollDepth: null,
  lastLink: null,
};

function urlFor(mode: Mode): string {
  return mode === 'static' ? `${SAMPLE_STUDY_URL}?page-mode=static` : SAMPLE_STUDY_URL;
}

function ms(value: number | null): string {
  return value === null ? '–' : `${(value / 1000).toFixed(1)} s`;
}

function describeLink(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host || parsed.protocol;
  } catch {
    return 'invalid';
  }
}

export function SpikeReaderScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const [mode, setMode] = useState<Mode>('page');
  const [attempt, setAttempt] = useState(0);
  // Static mode only: Adobe sets body { touch-action: pinch-zoom }, which blocks finger scrolling.
  const [touchFix, setTouchFix] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [measurements, setMeasurements] = useState<Measurements>(EMPTY);
  const loadStartedAt = useRef<number | null>(null);
  const webViewRef = useRef<ComponentRef<typeof WebView>>(null);
  const injectedEarly = useRef(false);

  const studyUrl = urlFor(mode);
  const pageScript =
    mode === 'static' && touchFix ? `${TOUCH_FIX_SCRIPT}\n${METRICS_SCRIPT}` : METRICS_SCRIPT;

  function restart(nextMode: Mode, nextTouchFix = touchFix) {
    setMode(nextMode);
    setTouchFix(nextTouchFix);
    setMeasurements(EMPTY);
    setStatus('loading');
    injectedEarly.current = false;
    setAttempt((n) => n + 1);
  }

  function onShouldStartLoadWithRequest(request: ShouldStartLoadRequest): boolean {
    const decision = decideNavigation(SAMPLE_STUDY_URL, request);
    if (decision.action === 'load') return true;
    const label =
      decision.action === 'open-external'
        ? `opened outside: ${describeLink(decision.url)}`
        : `blocked (${decision.reason}): ${describeLink(request.url)}`;
    setMeasurements((m) => ({ ...m, lastLink: label }));
    if (decision.action === 'open-external') {
      Linking.openURL(decision.url).catch(() => undefined);
    }
    return false;
  }

  const button = (selected: boolean) => [
    styles.button,
    {
      minHeight: minTouchTarget,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderColor: colors.outline,
      backgroundColor: selected ? colors.primary : colors.surface,
    },
  ];
  const buttonText = (selected: boolean) => [
    typography.label,
    { color: selected ? colors.onPrimary : colors.text },
  ];

  return (
    <SafeAreaView
      testID="spike-reader"
      edges={['top', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View style={[styles.header, { padding: spacing.sm, gap: spacing.sm }]}>
        <Pressable
          testID="spike-reader-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={button(false)}
        >
          <Text style={buttonText(false)}>Back</Text>
        </Pressable>
        <View style={[styles.row, { gap: spacing.xs }]} accessibilityLabel="Reader mode">
          {(['page', 'static'] as const).map((m) => (
            <Pressable
              key={m}
              testID={`spike-reader-mode-${m}`}
              accessibilityRole="radio"
              accessibilityLabel={m === 'page' ? 'Page mode' : 'Static mode'}
              accessibilityState={{ checked: mode === m }}
              onPress={() => restart(m)}
              style={button(mode === m)}
            >
              <Text style={buttonText(mode === m)}>{m === 'page' ? 'Page' : 'Static'}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          testID="spike-reader-reload"
          accessibilityRole="button"
          accessibilityLabel="Reload the study"
          onPress={() => restart(mode)}
          style={button(false)}
        >
          <Text style={buttonText(false)}>Reload</Text>
        </Pressable>
      </View>

      {mode === 'static' ? (
        <View style={[styles.row, { paddingHorizontal: spacing.sm, gap: spacing.sm }]}>
          <Pressable
            testID="spike-reader-touch-fix"
            accessibilityRole="switch"
            accessibilityLabel="Scroll fix"
            accessibilityState={{ checked: touchFix }}
            onPress={() => restart(mode, !touchFix)}
            style={button(touchFix)}
          >
            <Text style={buttonText(touchFix)}>
              {touchFix ? 'Scroll fix: on' : 'Scroll fix: off'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View
        testID="spike-reader-metrics"
        style={{
          paddingHorizontal: spacing.md,
          paddingBottom: spacing.xs,
          borderBottomColor: colors.border,
          borderBottomWidth: 1,
        }}
      >
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {`${mode} · load ${ms(measurements.loadMs)} · first content ${ms(measurements.firstContentMs)} · largest ${ms(measurements.largestContentMs)}`}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {`data ≥ ${measurements.transferBytes === null ? '–' : `${Math.round(measurements.transferBytes / 1024)} KB`} (${measurements.resourceCount ?? '–'} files) · scroll ${measurements.scrollDepth === null ? '–' : `${Math.round(measurements.scrollDepth * 100)}%`}`}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]} numberOfLines={1}>
          {`last link: ${measurements.lastLink ?? '–'}`}
        </Text>
      </View>

      <View style={styles.fill}>
        <WebView
          key={`${mode}-${touchFix}-${attempt}`}
          testID="spike-reader-webview"
          {...READER_WEBVIEW_PROPS}
          source={{ uri: studyUrl }}
          ref={webViewRef}
          // Android doesn't always run document-start scripts, so inject at three points.
          // The scripts guard themselves and run once per page.
          injectedJavaScriptBeforeContentLoaded={pageScript}
          injectedJavaScript={pageScript}
          onLoadProgress={({ nativeEvent }) => {
            if (!injectedEarly.current && nativeEvent.progress >= 0.3) {
              injectedEarly.current = true;
              webViewRef.current?.injectJavaScript(pageScript);
            }
          }}
          onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
          onLoadStart={() => {
            loadStartedAt.current ??= performance.now();
          }}
          onLoadEnd={() => {
            const started = loadStartedAt.current;
            loadStartedAt.current = null;
            setMeasurements((m) => ({
              ...m,
              loadMs: started === null ? m.loadMs : Math.round(performance.now() - started),
            }));
            setStatus((s) => (s === 'error' ? s : 'ready'));
          }}
          onError={() => setStatus('error')}
          onHttpError={() => setStatus('error')}
          onMessage={(event) => {
            // Only the sample study may speak (.claude/rules/reader.md), as in the real reader.
            if (!isMessageFromStudy(SAMPLE_STUDY_URL, event.nativeEvent.url)) return;
            const message = parseReaderMessage(event.nativeEvent.data);
            if (!message) return;
            if (message.type === 'scroll') {
              setMeasurements((m) => ({ ...m, scrollDepth: message.depth }));
            } else if (message.type === 'metrics') {
              if (message.firstContentMs !== null) {
                setStatus((s) => (s === 'loading' ? 'ready' : s));
              }
              setMeasurements((m) => ({
                ...m,
                firstContentMs: message.firstContentMs,
                largestContentMs: message.largestContentMs,
                transferBytes: message.transferBytes,
                resourceCount: message.resourceCount,
              }));
            }
          }}
          style={{ backgroundColor: colors.background }}
        />
        {status !== 'ready' ? (
          <View
            testID={status === 'error' ? 'spike-reader-error' : 'spike-reader-loading'}
            style={[styles.overlay, { backgroundColor: colors.background, gap: spacing.md }]}
          >
            {status === 'loading' ? (
              <>
                <ActivityIndicator color={colors.icon} />
                <Text style={[typography.body, { color: colors.textMuted }]}>
                  Loading the study…
                </Text>
              </>
            ) : (
              <>
                <Text style={[typography.body, { color: colors.textDanger }]}>
                  The study couldn’t load. Check your connection.
                </Text>
                <Pressable
                  testID="spike-reader-retry"
                  accessibilityRole="button"
                  accessibilityLabel="Try loading the study again"
                  onPress={() => restart(mode)}
                  style={button(false)}
                >
                  <Text style={buttonText(false)}>Retry</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  row: {
    flexDirection: 'row',
  },
  button: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
