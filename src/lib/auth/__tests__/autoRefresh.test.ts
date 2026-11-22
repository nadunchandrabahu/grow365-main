import type { AppStateStatus } from 'react-native';

import { bindAutoRefreshToAppState, type AppStateLike } from '@/lib/auth/autoRefresh';

function fakeAppState(initial: AppStateStatus) {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const appState: AppStateLike & {
    emit: (s: AppStateStatus) => void;
    listenerCount: () => number;
  } = {
    currentState: initial,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    emit: (state) => {
      appState.currentState = state;
      listeners.forEach((l) => l(state));
    },
    listenerCount: () => listeners.size,
  };
  return appState;
}

function fakeAuth() {
  return { startAutoRefresh: jest.fn(async () => {}), stopAutoRefresh: jest.fn(async () => {}) };
}

describe('auto-refresh follows the app state', () => {
  it('starts refreshing straight away when the app is in the foreground', () => {
    const auth = fakeAuth();
    bindAutoRefreshToAppState(auth, fakeAppState('active'));
    expect(auth.startAutoRefresh).toHaveBeenCalledTimes(1);
    expect(auth.stopAutoRefresh).not.toHaveBeenCalled();
  });

  it('stays stopped when bound while the app is in the background', () => {
    const auth = fakeAuth();
    bindAutoRefreshToAppState(auth, fakeAppState('background'));
    expect(auth.startAutoRefresh).not.toHaveBeenCalled();
    expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
  });

  it.each([['unknown' as AppStateStatus], [null]])(
    'leaves supabase-js’s own ticker alone while the state is %p (iOS at launch)',
    (state) => {
      const auth = fakeAuth();
      const appState = fakeAppState('active');
      appState.currentState = state;
      bindAutoRefreshToAppState(auth, appState);
      expect(auth.startAutoRefresh).not.toHaveBeenCalled();
      expect(auth.stopAutoRefresh).not.toHaveBeenCalled();

      appState.emit('background');
      expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
    },
  );

  it('stops in the background and inactive states and starts again when active', () => {
    const auth = fakeAuth();
    const appState = fakeAppState('active');
    bindAutoRefreshToAppState(auth, appState);

    appState.emit('background');
    expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
    appState.emit('inactive');
    expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(2);
    appState.emit('active');
    expect(auth.startAutoRefresh).toHaveBeenCalledTimes(2);
  });

  it('removes its listener and stops refreshing when unbound', () => {
    const auth = fakeAuth();
    const appState = fakeAppState('active');
    const unbind = bindAutoRefreshToAppState(auth, appState);
    expect(appState.listenerCount()).toBe(1);

    unbind();
    expect(appState.listenerCount()).toBe(0);
    expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
    appState.emit('active');
    expect(auth.startAutoRefresh).toHaveBeenCalledTimes(1);
  });

  it('swallows a failed start or stop instead of crashing the app', async () => {
    const auth = {
      startAutoRefresh: jest.fn(async () => {
        throw new Error('boom');
      }),
      stopAutoRefresh: jest.fn(async () => {
        throw new Error('boom');
      }),
    };
    const appState = fakeAppState('active');
    expect(() => bindAutoRefreshToAppState(auth, appState)).not.toThrow();
    appState.emit('background');
    // Let the rejected promises settle; an unhandled rejection would fail the test run.
    await new Promise((resolve) => setImmediate(resolve));
    expect(auth.stopAutoRefresh).toHaveBeenCalled();
  });
});
