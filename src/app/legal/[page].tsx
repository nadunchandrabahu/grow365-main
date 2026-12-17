import { useLocalSearchParams } from 'expo-router';

import { LegalPageScreen } from '@/features/legal/components/LegalPageScreen';

/** A legal page built into the app, signed in or out: /legal/privacy, /legal/terms, … */
export default function LegalPageRoute() {
  const { page } = useLocalSearchParams<{ page?: string }>();
  return <LegalPageScreen slug={page} />;
}
