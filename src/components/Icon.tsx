import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, useWindowDimensions } from 'react-native';

/** expo-symbols' own default size. */
const DEFAULT_SIZE = 24;

/**
 * The app's icon (task 6.3): expo-symbols' SymbolView, with one fix for Android. There it draws the
 * icon as a font glyph inside a box of `size`, and the glyph grows with the phone's text size, so
 * at large sizes it overflowed its box and was cut off. Here the glyph is asked for at
 * `size / fontScale`, which the text size brings back to `size`, and the box stays `size`. On iOS
 * the symbols are images, which don't follow the text size, so props pass straight through.
 *
 * Use this instead of importing SymbolView (src/components/__tests__/Icon.test.tsx checks).
 */
export function Icon({ size = DEFAULT_SIZE, style, ...props }: SymbolViewProps) {
  const { fontScale } = useWindowDimensions();
  if (Platform.OS !== 'android') return <SymbolView size={size} style={style} {...props} />;
  const scale = fontScale > 0 ? fontScale : 1;
  return (
    <SymbolView size={size / scale} style={[{ width: size, height: size }, style]} {...props} />
  );
}

export type { SymbolViewProps as IconProps };
