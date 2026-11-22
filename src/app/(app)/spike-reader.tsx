import { Redirect } from 'expo-router';

import { SpikeReaderScreen } from '@/features/reader/spike/SpikeReaderScreen';
import { requireEnv } from '@/lib/env';

/** SPIKE 0.7 (throwaway, never in prod builds' navigation). */
export default function SpikeReaderRoute() {
  if (requireEnv().appEnv === 'prod') return <Redirect href="/" />;
  return <SpikeReaderScreen />;
}
