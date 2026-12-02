import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { parseScannedInvite } from '@/features/groups/lib/invite';
import { useTheme } from '@/theme';

/** The hint under the frame changes with a short fade; instant with Reduce Motion. */
const HINT_IN = FadeIn.duration(180).reduceMotion(ReduceMotion.System);
const HINT_OUT = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

/** The frame is a guide, not a crop: the camera reads a code anywhere in view. */
const FRAME_MAX = 260;

/**
 * Scan a group's QR code (task 6.1d), from the Groups tab. The camera permission is asked here,
 * when the person has just chosen to scan, never earlier. If it's refused, the screen says why the
 * camera is needed and offers to ask again, or the phone's Settings once the phone won't ask.
 *
 * A Grow365 invite opens the group's page in place of the scanner (Join still asks for the
 * password on locked groups), with a light tap. Any other code says it isn't a group invite and
 * scanning carries on. The camera stays dark on every theme, so its controls use the scrim colours;
 * the close button is a scrim disc, so it reads on the explanation screen's theme too.
 */
export function ScanInviteScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const asked = useRef(false);

  // Ask once, as the scanner opens (the person just chose to scan).
  useEffect(() => {
    if (permission?.status === 'undetermined' && !asked.current) {
      asked.current = true;
      void requestPermission();
    }
  }, [permission, requestPermission]);

  // The camera (and the moment before it opens) is dark on every theme; the explanation for a
  // refused camera is an ordinary screen in the person's theme.
  const refused =
    permission !== null && !permission.granted && permission.status !== 'undetermined';
  return (
    <View
      testID="scan-invite-screen"
      style={[styles.fill, { backgroundColor: refused ? colors.background : colors.scrim }]}
    >
      {refused ? null : <StatusBar style="light" />}
      {permission?.granted ? (
        <Scanner
          onInvite={(groupId) =>
            router.replace({ pathname: '/groups/[id]', params: { id: groupId } })
          }
        />
      ) : permission === null || permission.status === 'undetermined' ? (
        <View style={[styles.fill, styles.centered]}>
          <ActivityIndicator accessibilityLabel="Opening the camera" color={colors.onScrim} />
        </View>
      ) : (
        <NoCamera canAskAgain={permission.canAskAgain} onAsk={() => void requestPermission()} />
      )}
      <CloseButton onPress={() => router.back()} />
    </View>
  );
}

function Scanner({ onInvite }: { onInvite: (groupId: string) => void }) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const opened = useRef(false);
  const lastForeign = useRef<string | null>(null);
  const [foreign, setForeign] = useState(false);
  const frame = Math.min(FRAME_MAX, width * 0.7);

  // Called for every frame that holds a code: state changes only when the answer changes.
  const onScanned = ({ data }: BarcodeScanningResult) => {
    if (opened.current) return;
    const groupId = parseScannedInvite(data);
    if (groupId !== null) {
      opened.current = true;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      onInvite(groupId);
      return;
    }
    if (lastForeign.current === data) return;
    lastForeign.current = data;
    setForeign(true);
  };

  return (
    <>
      <CameraView
        testID="scan-camera"
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={onScanned}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        pointerEvents="box-none"
        style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.xl }]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.frame,
            { width: frame, height: frame, borderRadius: radii.xl, borderColor: colors.onScrim },
          ]}
        />
        <View
          style={[
            styles.hint,
            {
              borderRadius: radii.pill,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.sm,
              backgroundColor: colors.scrim,
            },
          ]}
        >
          {foreign ? (
            <Animated.Text
              key="foreign"
              entering={HINT_IN}
              exiting={HINT_OUT}
              testID="scan-foreign"
              accessibilityRole="alert"
              style={[typography.label, styles.centeredText, { color: colors.onScrim }]}
            >
              That QR code isn’t a Grow365 group invite.
            </Animated.Text>
          ) : (
            <Animated.Text
              key="hint"
              entering={HINT_IN}
              exiting={HINT_OUT}
              testID="scan-hint"
              style={[typography.label, styles.centeredText, { color: colors.onScrim }]}
            >
              Point the camera at a group’s QR code.
            </Animated.Text>
          )}
        </View>
      </SafeAreaView>
    </>
  );
}

function NoCamera({ canAskAgain, onAsk }: { canAskAgain: boolean; onAsk: () => void }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.fill, styles.centered, { padding: spacing.xl, gap: spacing.lg }]}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView
          name={{ ios: 'camera', android: 'photo_camera' }}
          size={40}
          tintColor={colors.icon}
        />
      </View>
      <Text
        accessibilityRole="header"
        style={[typography.heading, styles.centeredText, { color: colors.heading }]}
      >
        Camera needed to scan
      </Text>
      <Text
        testID="scan-no-camera"
        style={[typography.body, styles.centeredText, { color: colors.text }]}
      >
        {canAskAgain
          ? 'Grow365 uses the camera only to read a group’s QR code. Nothing is recorded or saved.'
          : 'Camera access is off for Grow365. Turn it on in Settings to scan a group’s QR code. The camera is used only to read the code.'}
      </Text>
      {canAskAgain ? (
        <Button testID="scan-allow" label="Allow the camera" onPress={onAsk} />
      ) : (
        <Button
          testID="scan-settings"
          label="Open Settings"
          onPress={() => void Linking.openSettings()}
        />
      )}
    </SafeAreaView>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  const { colors, spacing, minTouchTarget } = useTheme();
  return (
    <SafeAreaView edges={['top', 'left']} pointerEvents="box-none" style={styles.closeArea}>
      <Pressable
        testID="scan-close"
        accessibilityRole="button"
        accessibilityLabel="Close the scanner"
        onPress={onPress}
        hitSlop={spacing.xs}
        style={({ pressed }) => [
          styles.close,
          {
            width: minTouchTarget,
            height: minTouchTarget,
            borderRadius: minTouchTarget / 2,
            margin: spacing.md,
            backgroundColor: colors.scrim,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <SymbolView
          name={{ ios: 'xmark', android: 'close' }}
          size={20}
          tintColor={colors.onScrim}
        />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  frame: { borderWidth: 3 },
  hint: { maxWidth: '100%' },
  closeArea: { position: 'absolute', top: 0, left: 0 },
  close: { alignItems: 'center', justifyContent: 'center' },
});
