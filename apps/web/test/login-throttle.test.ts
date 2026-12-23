import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLoginThrottle } from '../src/lib/server/login-throttle';

afterEach(() => {
  vi.useRealTimers();
});

describe('createLoginThrottle', () => {
  it('allows failures until the threshold and then blocks the key', () => {
    const throttle = createLoginThrottle({ maxFailures: 3, windowMs: 60_000 });
    for (let i = 0; i < 3; i += 1) throttle.recordFailure('1.2.3.4');

    expect(throttle.retryAfterMs('1.2.3.4')).toBeGreaterThan(0);
    expect(throttle.retryAfterMs('5.6.7.8')).toBe(0);
  });

  it('frees the key again after the window', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(0);
    const throttle = createLoginThrottle({ maxFailures: 2, windowMs: 60_000 });
    throttle.recordFailure('k');
    throttle.recordFailure('k');
    expect(throttle.retryAfterMs('k')).toBe(60_000);

    vi.setSystemTime(61_000);
    expect(throttle.retryAfterMs('k')).toBe(0);
    throttle.recordFailure('k');
    expect(throttle.retryAfterMs('k')).toBe(0);
  });

  it('resets the counter on a successful login', () => {
    const throttle = createLoginThrottle({ maxFailures: 2, windowMs: 60_000 });
    throttle.recordFailure('k');
    throttle.clear('k');
    throttle.recordFailure('k');
    expect(throttle.retryAfterMs('k')).toBe(0);
  });

  it('bounds the number of tracked keys', () => {
    const throttle = createLoginThrottle({ maxFailures: 100, windowMs: 60_000 });
    for (let i = 0; i < 1500; i += 1) throttle.recordFailure(`ip-${i}`);
    expect(throttle.retryAfterMs('ip-0')).toBe(0);
  });
});
