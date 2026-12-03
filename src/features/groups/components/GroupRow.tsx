import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

import { useTheme } from '@/theme';

/** The lock shown on groups that ask for a password (R5). */
export function LockMark({ testID, size = 16 }: { testID?: string; size?: number }) {
  const { colors, typography } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SymbolView
        name={{ ios: 'lock.fill', android: 'lock' }}
        size={size}
        tintColor={colors.textMuted}
        fallback={<Text style={[typography.caption, { color: colors.textMuted }]}>Locked</Text>}
      />
    </View>
  );
}

// Kept here too for older imports; it lives in lib/initial.ts so GroupPicture can use it.
export { initialOf } from '@/features/groups/lib/initial';
