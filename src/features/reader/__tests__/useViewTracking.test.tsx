import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useViewTracking } from '@/features/reader/hooks/useViewTracking';

// Task 2.5, SPEC R3: count foreground seconds once the page shows; pause in the background and
// when the screen closes or loses focus; report every 15 s and on every pause. Jest's fake timers
// also move the clock that now() reads.
let appStateListener: ((state: AppStateStatus) => void) | undefined;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z') });
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener as (state: AppStateStatus) => void;
    return { remove: jest.fn() };
  });
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function setup(active: boolean) {
  const onReport = jest.fn();
  const hook = await renderHook(
    ({ on }: { on: boolean }) => useViewTracking({ active: on, onReport }),
    {
      initialProps: { on: active },
    },
  );
  return { onReport, hook };
}

it('counts nothing before the page shows', async () => {
  const { onReport } = await setup(false);
  await act(() => jest.advanceTimersByTime(60_000));
  expect(onReport).not.toHaveBeenCalled();
});

it('reports every 15 seconds while reading', async () => {
  const { onReport } = await setup(true);
  await act(() => jest.advanceTimersByTime(45_000));
  expect(onReport.mock.calls).toEqual([[15], [15], [15]]);
});

it('reports what is left when the screen closes', async () => {
  const { onReport, hook } = await setup(true);
  await act(() => jest.advanceTimersByTime(22_500));
  await hook.unmount();
  expect(onReport.mock.calls).toEqual([[15], [7]]);
});

it('pauses in the background, reporting first, and carries on when the app returns', async () => {
  const { onReport } = await setup(true);
  await act(() => jest.advanceTimersByTime(8_000));
  await act(() => appStateListener?.('background'));
  expect(onReport.mock.calls).toEqual([[8]]);
  await act(() => jest.advanceTimersByTime(120_000)); // away for two minutes: not counted
  expect(onReport).toHaveBeenCalledTimes(1);
  await act(() => appStateListener?.('active'));
  await act(() => jest.advanceTimersByTime(15_000));
  expect(onReport.mock.calls).toEqual([[8], [15]]);
});

it('pauses when the screen loses focus or the page stops showing', async () => {
  const { onReport, hook } = await setup(true);
  await act(() => jest.advanceTimersByTime(5_000));
  await hook.rerender({ on: false });
  expect(onReport.mock.calls).toEqual([[5]]);
  await act(() => jest.advanceTimersByTime(60_000));
  expect(onReport).toHaveBeenCalledTimes(1);
});

it('counts as soon as it mounts when the app state is still unknown, and pauses when inactive', async () => {
  Object.defineProperty(AppState, 'currentState', { value: 'unknown', configurable: true });
  const { onReport } = await setup(true);
  await act(() => jest.advanceTimersByTime(3_000));
  await act(() => appStateListener?.('inactive'));
  expect(onReport.mock.calls).toEqual([[3]]);
});

it('doesn’t report less than a second', async () => {
  const { onReport, hook } = await setup(true);
  await act(() => jest.advanceTimersByTime(400));
  await hook.unmount();
  expect(onReport).not.toHaveBeenCalled();
});
