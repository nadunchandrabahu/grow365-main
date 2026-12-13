import { createQueryClient } from '@/lib/queryClient';

// Speed (2026-12-14): screens reuse data fetched in the last 30 s instead of refetching
// everything each time they open; an explicit refresh (invalidation) still fetches at once.
describe('createQueryClient', () => {
  afterEach(() => jest.useRealTimers());

  it('reuses data fetched in the last 30 seconds', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T08:00:00Z') });
    const client = createQueryClient();
    const queryFn = jest.fn().mockResolvedValue('first');

    await client.fetchQuery({ queryKey: ['k'], queryFn });
    jest.advanceTimersByTime(29_000);
    await client.fetchQuery({ queryKey: ['k'], queryFn });

    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('fetches again once the data is older than 30 seconds', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T08:00:00Z') });
    const client = createQueryClient();
    const queryFn = jest.fn().mockResolvedValue('value');

    await client.fetchQuery({ queryKey: ['k'], queryFn });
    jest.advanceTimersByTime(31_000);
    await client.fetchQuery({ queryKey: ['k'], queryFn });

    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it('still fetches straight away after an invalidation', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-14T08:00:00Z') });
    const client = createQueryClient();
    const queryFn = jest.fn().mockResolvedValue('value');

    await client.fetchQuery({ queryKey: ['k'], queryFn });
    await client.invalidateQueries({ queryKey: ['k'] });
    await client.fetchQuery({ queryKey: ['k'], queryFn });

    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it('retries a failed request once', async () => {
    const client = createQueryClient();
    expect(client.getDefaultOptions().queries?.retry).toBe(1);
  });
});
