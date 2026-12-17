import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { Text } from 'react-native';

import { useSuggestedName } from '@/features/auth/api/socialSignIn';
import { AuthProvider, useAuth } from '@/features/auth/components/AuthProvider';
import { useAccountNotice } from '@/features/auth/store/accountNotice';
import type { AppStateLike } from '@/lib/auth/autoRefresh';
import { createQueryClient } from '@/lib/queryClient';
import { createFakeSupabase, fakeSession } from '@/test/fakeSupabase';

function fakeAppState(initial: AppStateStatus) {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const appState: AppStateLike & { emit: (s: AppStateStatus) => void; size: () => number } = {
    currentState: initial,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    emit: (state) => listeners.forEach((l) => l(state)),
    size: () => listeners.size,
  };
  return appState;
}

function Probe() {
  const { status, session, recovering, finishRecovery } = useAuth();
  return (
    <>
      <Text testID="probe">{`${status}|${session?.user.email ?? 'none'}|${recovering}`}</Text>
      <Text testID="finish" onPress={finishRecovery}>
        finish
      </Text>
    </>
  );
}

async function renderProvider(initialSession: Parameters<typeof createFakeSupabase>[0]) {
  const fake = createFakeSupabase(initialSession);
  const appState = fakeAppState('active');
  const view = await render(
    <QueryClientProvider client={createQueryClient()}>
      <AuthProvider client={fake.client} appState={appState}>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { fake, appState, view };
}

describe('AuthProvider', () => {
  afterEach(() => {
    useAccountNotice.getState().clear();
    useSuggestedName.getState().set(null);
  });

  it('is loading until the stored session has been read', async () => {
    await renderProvider(undefined);
    expect(screen.getByTestId('probe')).toHaveTextContent('loading|none|false');
  });

  it('reports a stored session as signed in', async () => {
    await renderProvider(fakeSession('alice@test.local'));
    expect(await screen.findByText('signedIn|alice@test.local|false')).toBeOnTheScreen();
  });

  it('reports no stored session as signed out', async () => {
    await renderProvider(null);
    expect(await screen.findByText('signedOut|none|false')).toBeOnTheScreen();
  });

  it('follows sign-in, token refresh and sign-out events', async () => {
    const { fake } = await renderProvider(null);
    expect(await screen.findByText('signedOut|none|false')).toBeOnTheScreen();

    await act(async () => fake.emit('SIGNED_IN', fakeSession('bob@test.local')));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedIn|bob@test.local|false');

    await act(async () => fake.emit('TOKEN_REFRESHED', fakeSession('bob@test.local')));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedIn|bob@test.local|false');

    await act(async () => fake.emit('SIGNED_OUT', null));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedOut|none|false');
  });

  it('marks a password-recovery session until the new password is set', async () => {
    const { fake } = await renderProvider(null);
    expect(await screen.findByText('signedOut|none|false')).toBeOnTheScreen();

    await act(async () => fake.emit('PASSWORD_RECOVERY', fakeSession('alice@test.local')));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedIn|alice@test.local|true');

    // Later events (e.g. USER_UPDATED after the password change) don't end recovery by themselves.
    await act(async () => fake.emit('USER_UPDATED', fakeSession('alice@test.local')));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedIn|alice@test.local|true');

    await fireEvent.press(screen.getByTestId('finish'));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedIn|alice@test.local|false');
  });

  it('ends recovery when the session ends', async () => {
    const { fake } = await renderProvider(null);
    await screen.findByText('signedOut|none|false');
    await act(async () => fake.emit('PASSWORD_RECOVERY', fakeSession()));
    await act(async () => fake.emit('SIGNED_OUT', null));
    expect(screen.getByTestId('probe')).toHaveTextContent('signedOut|none|false');
  });

  it('runs token refresh only while the app is in the foreground', async () => {
    const { fake, appState } = await renderProvider(fakeSession());
    expect(fake.auth.startAutoRefresh).toHaveBeenCalledTimes(1);

    await act(async () => appState.emit('background'));
    expect(fake.auth.stopAutoRefresh).toHaveBeenCalledTimes(1);

    await act(async () => appState.emit('active'));
    expect(fake.auth.startAutoRefresh).toHaveBeenCalledTimes(2);
  });

  it('unsubscribes from auth events and app state, and stops refreshing, when unmounted', async () => {
    const { fake, appState, view } = await renderProvider(fakeSession());
    expect(fake.listenerCount()).toBe(1);
    expect(appState.size()).toBe(1);

    await view.unmount();

    expect(fake.listenerCount()).toBe(0);
    expect(appState.size()).toBe(0);
    expect(fake.auth.stopAutoRefresh).toHaveBeenCalled();
  });

  // One-off messages for the signed-out screens must not reach the next person (2026-12-17).
  it('drops the Welcome notice when someone signs in', async () => {
    const { fake } = await renderProvider(null);
    expect(await screen.findByText('signedOut|none|false')).toBeOnTheScreen();
    useAccountNotice.getState().show('accountDeleted');

    await act(async () => fake.emit('SIGNED_IN', fakeSession('bob@test.local')));
    expect(useAccountNotice.getState().notice).toBeNull();
  });

  it('keeps a notice set while signed in, for Welcome after the sign-out', async () => {
    const { fake } = await renderProvider(fakeSession('alice@test.local'));
    expect(await screen.findByText('signedIn|alice@test.local|false')).toBeOnTheScreen();
    useAccountNotice.getState().show('accountClosed');
    await act(async () => fake.emit('TOKEN_REFRESHED', fakeSession('alice@test.local')));
    await act(async () => fake.emit('SIGNED_OUT', null));
    expect(useAccountNotice.getState().notice).toBe('accountClosed');
  });

  it('forgets the name Apple shared when that person signs out', async () => {
    const { fake } = await renderProvider(fakeSession('ada@test.local'));
    expect(await screen.findByText('signedIn|ada@test.local|false')).toBeOnTheScreen();
    useSuggestedName.getState().set('Ada Lovelace');

    await act(async () => fake.emit('SIGNED_OUT', null));
    expect(useSuggestedName.getState().name).toBeNull();
  });

  it('throws a clear error when used outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Probe />)).rejects.toThrow('useAuth must be used inside <AuthProvider>');
  });
});
