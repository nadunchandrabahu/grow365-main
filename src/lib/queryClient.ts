import { QueryClient } from '@tanstack/react-query';

/** The app's TanStack Query client. Query hooks keep their own options to a minimum. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // One quick retry covers a dropped request without leaving the user waiting.
      queries: { retry: 1 },
    },
  });
}
