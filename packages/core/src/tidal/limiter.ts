import type { RateLimiter } from './types.js';

export interface TokenBucketOptions {
  /** Maximum burst, in requests. */
  capacity?: number;
  /** Sustained refill rate. */
  refillPerSec?: number;
  /** Injectable clock and sleep, used by tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Token bucket that starts **empty** on purpose: no initial burst after a cold
 * start, just a steady rate. Defaults match Tidal's observed safe limit.
 *
 * Credit is tracked in milliseconds rather than fractional tokens: adding 0.1
 * ten times gives 0.9999999999999999, which made a 2 req/s bucket wait 11 polls
 * instead of 10.
 */
export class TokenBucket implements RateLimiter {
  private creditMs = 0;
  private last: number;

  private readonly capacityMs: number;
  private readonly refillMsPerToken: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: TokenBucketOptions = {}) {
    const capacity = options.capacity ?? 3;
    const refillPerSec = options.refillPerSec ?? 2;
    if (refillPerSec <= 0) throw new Error('refillPerSec must be positive');
    if (capacity < 1) throw new Error('capacity must be at least 1');

    this.refillMsPerToken = 1000 / refillPerSec;
    this.capacityMs = capacity * this.refillMsPerToken;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
    this.last = this.now();
  }

  async acquire(): Promise<void> {
    for (;;) {
      const now = this.now();
      this.creditMs = Math.min(
        this.capacityMs,
        this.creditMs + Math.max(0, now - this.last),
      );
      this.last = now;

      if (this.creditMs >= this.refillMsPerToken) {
        this.creditMs -= this.refillMsPerToken;
        return;
      }

      await this.sleep(50);
    }
  }

  drain(): void {
    this.creditMs = 0;
    this.last = this.now();
  }

  /** Available whole-token credit. Visible for tests. */
  available(): number {
    return this.creditMs / this.refillMsPerToken;
  }
}
