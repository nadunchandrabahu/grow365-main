import { fetchHealth, healthKeys } from '@/features/home/api/health';
import type { AppSupabaseClient } from '@/lib/supabase';

function fakeClient(response: { data: unknown; error: unknown }) {
  const rpc = jest.fn().mockResolvedValue(response);
  return { client: { rpc } as unknown as AppSupabaseClient, rpc };
}

describe('fetchHealth', () => {
  it('calls the health() RPC and returns ok', async () => {
    const { client, rpc } = fakeClient({ data: 'ok', error: null });
    await expect(fetchHealth(client)).resolves.toBe('ok');
    expect(rpc).toHaveBeenCalledWith('health');
  });

  it('throws when Supabase returns an error', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'FetchError: offline' } });
    await expect(fetchHealth(client)).rejects.toThrow('Health check failed');
  });

  it('throws when the server answers with something unexpected', async () => {
    const { client } = fakeClient({ data: 'maintenance', error: null });
    await expect(fetchHealth(client)).rejects.toThrow('Health check failed');
  });

  it('has a stable query key', () => {
    expect(healthKeys.all).toEqual(['health']);
  });
});
