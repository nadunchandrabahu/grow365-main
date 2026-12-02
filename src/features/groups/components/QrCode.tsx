import qrcodeGenerator from 'qrcode-generator';
import { useMemo } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

/** Light squares around the code; the QR standard asks for four modules. */
const QUIET_ZONE = 4;

type Run = { row: number; col: number; length: number };

/**
 * The code's dark squares as runs along each row, so a typical invite (29–33 modules a side)
 * draws a few hundred views rather than a thousand. Error correction M: about 15% of the code
 * can be damaged or glared and still scan.
 */
export function qrRuns(value: string): { size: number; runs: Run[] } {
  const qr = qrcodeGenerator(0, 'M');
  qr.addData(value, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const runs: Run[] = [];
  for (let row = 0; row < size; row++) {
    let start = -1;
    for (let col = 0; col <= size; col++) {
      const dark = col < size && qr.isDark(row, col);
      if (dark && start < 0) start = col;
      if (!dark && start >= 0) {
        runs.push({ row, col: start, length: col - start });
        start = -1;
      }
    }
  }
  return { size, runs };
}

/**
 * A QR code drawn with plain views (task 6.1d; `qrcode-generator`, no native code). Each square
 * is a whole number of device pixels, so edges stay sharp for the camera. Brand-blue on white in
 * every theme. One image for screen readers, described by `accessibilityLabel`.
 */
export function QrCode({
  value,
  size,
  accessibilityLabel,
  testID,
}: {
  value: string;
  size: number;
  accessibilityLabel: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const { size: modules, runs } = useMemo(() => qrRuns(value), [value]);
  const ratio = PixelRatio.get();
  const span = modules + QUIET_ZONE * 2;
  // Whole device pixels per square; the card shrinks a little to fit them exactly.
  const cellPixels = Math.max(1, Math.floor((size * ratio) / span));
  const cell = cellPixels / ratio;
  const side = cell * span;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ width: side, height: side, backgroundColor: colors.qrBackground }}
    >
      {runs.map((run) => (
        <View
          key={`${run.row}-${run.col}`}
          style={[
            styles.square,
            {
              top: (run.row + QUIET_ZONE) * cell,
              left: (run.col + QUIET_ZONE) * cell,
              width: run.length * cell,
              height: cell,
              backgroundColor: colors.qrCode,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  square: { position: 'absolute' },
});
