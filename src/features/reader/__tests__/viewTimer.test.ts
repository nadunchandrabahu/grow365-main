import {
  createViewTimer,
  pauseTimer,
  resumeTimer,
  takeSeconds,
} from '@/features/reader/lib/viewTimer';

// Task 2.5, SPEC R3: foreground seconds after the page loads, paused in the background or when
// the screen closes. Plain numbers stand in for the clock (milliseconds).
describe('view timer', () => {
  it('counts nothing until it is resumed', () => {
    const timer = createViewTimer();
    expect(takeSeconds(timer, 60_000).seconds).toBe(0);
  });

  it('counts whole seconds while running and keeps the remainder for the next report', () => {
    let timer = resumeTimer(createViewTimer(), 1_000);
    let taken = takeSeconds(timer, 16_400); // 15.4 s
    expect(taken.seconds).toBe(15);
    timer = taken.timer;
    taken = takeSeconds(timer, 31_000); // 14.6 s more, plus the 0.4 s carried
    expect(taken.seconds).toBe(15);
  });

  it('stops counting while paused (background, screen closed) and picks up again', () => {
    let timer = resumeTimer(createViewTimer(), 0);
    timer = pauseTimer(timer, 10_000); // 10 s read
    timer = resumeTimer(timer, 70_000); // a minute away doesn't count
    expect(takeSeconds(timer, 75_000).seconds).toBe(15);
  });

  it('keeps the carried fraction across a pause', () => {
    let timer = resumeTimer(createViewTimer(), 0);
    const taken = takeSeconds(timer, 15_400); // 15 s reported, 0.4 s carried
    timer = pauseTimer(taken.timer, 16_000); // 0.6 s more, then paused
    expect(takeSeconds(timer, 90_000).seconds).toBe(1);
  });

  it('ignores a second resume or pause', () => {
    let timer = resumeTimer(createViewTimer(), 0);
    timer = resumeTimer(timer, 5_000); // still counting from 0
    timer = pauseTimer(timer, 8_000);
    timer = pauseTimer(timer, 50_000);
    expect(takeSeconds(timer, 90_000).seconds).toBe(8);
  });

  it('never counts backwards when the clock moves back', () => {
    const timer = resumeTimer(createViewTimer(), 10_000);
    expect(takeSeconds(timer, 4_000).seconds).toBe(0);
  });

  it('keeps running after a report', () => {
    const timer = resumeTimer(createViewTimer(), 0);
    const first = takeSeconds(timer, 15_000);
    expect(first.timer.runningSince).toBe(15_000);
    expect(takeSeconds(first.timer, 30_000).seconds).toBe(15);
  });
});
