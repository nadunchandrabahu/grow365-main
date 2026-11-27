import { View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { useCooldown } from '@/features/auth/hooks/useCooldown';
import { authErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

type Props = {
  testID: string;
  send: () => Promise<unknown>;
  pending: boolean;
  error: unknown;
  sent: boolean;
};

export const RESEND_COOLDOWN_SECONDS = 60;

/** "Send a new code", with a confirmation, a friendly error and a 60-second wait. */
export function ResendCodeButton({ testID, send, pending, error, sent }: Props) {
  const { spacing } = useTheme();
  const cooldown = useCooldown(RESEND_COOLDOWN_SECONDS);

  const onPress = () => {
    send().then(cooldown.start, () => undefined);
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <FormMessage
        testID={`${testID}-message`}
        tone={error ? 'error' : 'info'}
        message={error ? authErrorMessage(error) : sent ? 'We sent a new code.' : null}
      />
      <Button
        testID={testID}
        variant="secondary"
        label={cooldown.active ? `Send a new code (${cooldown.remaining})` : 'Send a new code'}
        accessibilityLabel={
          cooldown.active ? `Send a new code in ${cooldown.remaining} seconds` : 'Send a new code'
        }
        busy={pending}
        disabled={cooldown.active}
        onPress={onPress}
      />
    </View>
  );
}
