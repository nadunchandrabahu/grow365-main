import { Text } from 'react-native';

import { useTheme } from '@/theme';

type Props = {
  testID: string;
  message: string | null | undefined;
  tone?: 'error' | 'info';
};

/** A form-level message (server errors, "We sent a new code."), announced when it appears. */
export function FormMessage({ testID, message, tone = 'error' }: Props) {
  const { colors, typography } = useTheme();
  if (!message) return null;
  return (
    <Text
      testID={testID}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={[typography.body, { color: tone === 'error' ? colors.textDanger : colors.text }]}
    >
      {message}
    </Text>
  );
}
