import { QueryClient } from '@tanstack/react-query';

/** The app's TanStack Query client. Query hooks keep their own options to a minimum. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // One quick retry covers a dropped request without leaving the user waiting.
        retry: 1,
        // A screen reuses what was fetched in the last 30 s instead of refetching everything each
        // time it opens. Changes the app makes invalidate their queries, so those still refresh
        // at once; changes made elsewhere (other members, the day rolling over) show within 30 s.
        staleTime: 30_000,
      },
    },
  });
}
