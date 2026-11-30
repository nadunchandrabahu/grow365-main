import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ServerStatus } from '@/features/home/components/ServerStatus';
import type { AppSupabaseClient } from '@/lib/supabase';
import { ThemeProvider } from '@/theme';

async function setup(rpc: jest.Mock) {
  const client = { rpc } as unknown as AppSupabaseClient;
  // No retries and no garbage-collection timers, so failures show at once and Jest can exit.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider initialPreference="system">{children}</ThemeProvider>
    </QueryClientProvider>
  );
  await render(<ServerStatus client={client} appEnv="local" />, { wrapper });
}

describe('ServerStatus', () => {
  it('shows a loading state, then that the server is connected', async () => {
    await setup(jest.fn().mockResolvedValue({ data: 'ok', error: null }));

    expect(screen.getByText('Checking the server…')).toBeOnTheScreen();
    expect(await screen.findByText('Connected to the local server')).toBeOnTheScreen();
    expect(screen.getByTestId('server-status').props.accessibilityLabel).toBe(
      'Server status: connected to the local server',
    );
  });

  it('shows an error with a retry button that checks again', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'Network request failed' } })
      .mockResolvedValueOnce({ data: 'ok', error: null });
    await setup(rpc);

    expect(await screen.findByText('Can’t reach the server')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Check the server again' }));

    expect(await screen.findByText('Connected to the local server')).toBeOnTheScreen();
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
