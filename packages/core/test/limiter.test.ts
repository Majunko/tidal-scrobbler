import { describe, expect, it } from 'vitest';
import { TokenBucket } from '../src/tidal/index.js';

const fakeClock = () => {
  let current = 1_000_000;
  let sleeps = 0;
  return {
    now: () => current,
    sleep: async (ms: number) => {
      sleeps += 1;
      current += ms;
    },
    advance: (ms: number) => {
      current += ms;
    },
    get sleeps() {
      return sleeps;
    },
  };
};

const buildBucket = (clock: ReturnType<typeof fakeClock>) =>
  new TokenBucket({ capacity: 3, refillPerSec: 2, now: clock.now, sleep: clock.sleep });

describe('TokenBucket', () => {
  it('starts empty, so the first request has to wait for a token', async () => {
    const clock = fakeClock();
    const bucket = buildBucket(clock);

    await bucket.acquire();

    // 2 req/s => 500 ms for one token, polled every 50 ms.
    expect(clock.sleeps).toBe(10);
  });

  it('allows a burst up to capacity after an idle period', async () => {
    const clock = fakeClock();
    const bucket = buildBucket(clock);
    clock.advance(10_000);

    await bucket.acquire();
    await bucket.acquire();
    await bucket.acquire();

    expect(clock.sleeps).toBe(0);
    expect(bucket.available()).toBe(0);
  });

  it('waits again once the burst is spent', async () => {
    const clock = fakeClock();
    const bucket = buildBucket(clock);
    clock.advance(10_000);

    await bucket.acquire();
    await bucket.acquire();
    await bucket.acquire();
    expect(clock.sleeps).toBe(0);

    await bucket.acquire();
    expect(clock.sleeps).toBe(10);
  });

  it('drains the pool when Tidal answers 429', async () => {
    const clock = fakeClock();
    const bucket = buildBucket(clock);
    clock.advance(10_000);

    await bucket.acquire();
    bucket.drain();
    expect(bucket.available()).toBe(0);

    await bucket.acquire();
    expect(clock.sleeps).toBe(10);
  });

  it('never exceeds capacity', async () => {
    const clock = fakeClock();
    const bucket = buildBucket(clock);
    clock.advance(60_000);

    await bucket.acquire();
    expect(bucket.available()).toBe(2);
  });
});
