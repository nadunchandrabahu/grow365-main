import { useRouter } from 'expo-router';
import { Text } from 'react-native';

import { Button } from '@/components/form/Button';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useTheme } from '@/theme';

/** Error state for code screens opened without a valid `email` param. */
export function MissingEmail({ testID }: { testID: string }) {
  const { colors, typography } = useTheme();
  const router = useRouter();
  return (
    <AuthScreenLayout testID={testID} title="Something’s missing">
      <Text style={[typography.body, { color: colors.text }]}>
        We couldn’t tell which email to check.
      </Text>
      <Button
        testID={`${testID}-restart`}
        label="Back to start"
        onPress={() => router.replace('/welcome')}
      />
    </AuthScreenLayout>
  );
}
