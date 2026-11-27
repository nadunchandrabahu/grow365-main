import { useLocalSearchParams } from 'expo-router';

import { emailParamSchema } from '@/features/auth/schemas';

/** The `email` route param, validated (route params are external input). Null if invalid. */
export function useEmailParam(): string | null {
  const { email } = useLocalSearchParams<{ email?: string | string[] }>();
  const parsed = emailParamSchema.safeParse(Array.isArray(email) ? email[0] : email);
  return parsed.success ? parsed.data : null;
}
