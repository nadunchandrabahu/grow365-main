import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import type { AppSupabaseClient } from '@/lib/supabase';

export const healthKeys = {
  all: ['health'] as const,
};

const healthResponse = z.literal('ok');

/** Calls public.health(), the one RPC anon may use (SPEC §6). */
export async function fetchHealth(client: AppSupabaseClient): Promise<'ok'> {
  const { data, error } = await client.rpc('health');
  // The reason stays out of the message: it can include the server URL.
  if (error) throw new Error('Health check failed: the server returned an error');
  const parsed = healthResponse.safeParse(data);
  if (!parsed.success) throw new Error('Health check failed: unexpected response');
  return parsed.data;
}

export function useHealth(client: AppSupabaseClient) {
  return useQuery({
    queryKey: healthKeys.all,
    queryFn: () => fetchHealth(client),
  });
}
