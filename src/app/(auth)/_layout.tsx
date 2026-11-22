import { ThemedStack } from '@/components/ThemedStack';

/** Signed-out screens (SPEC §2 auth stack). The root layout keeps signed-in users out. */
export default function AuthLayout() {
  return <ThemedStack />;
}
