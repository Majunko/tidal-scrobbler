export interface LoginThrottleOptions {
  maxFailures?: number;
  windowMs?: number;
  now?: () => number;
}

export interface LoginThrottle {
  /** Milliseconds left before `key` may try again; 0 means allowed. */
  retryAfterMs(key: string): number;
  recordFailure(key: string): void;
  clear(key: string): void;
}

/**
 * In-memory failed-login throttle. The reverse proxy rate-limits `/login`
 * too, but an instance exposed without one should not allow unlimited
 * password guesses.
 */
export const createLoginThrottle = ({
  maxFailures = 10,
  windowMs = 15 * 60 * 1000,
  now = Date.now,
}: LoginThrottleOptions = {}): LoginThrottle => {
  const attempts = new Map<string, { count: number; resetAt: number }>();

  const prune = (at: number): void => {
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= at) attempts.delete(key);
    }
    // Bound memory when many addresses reach a directly exposed instance.
    while (attempts.size > 1000) {
      const oldest = attempts.keys().next().value;
      if (oldest === undefined) break;
      attempts.delete(oldest);
    }
  };

  return {
    retryAfterMs(key) {
      const at = now();
      prune(at);
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= at || entry.count < maxFailures) return 0;
      return entry.resetAt - at;
    },
    recordFailure(key) {
      const at = now();
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= at) {
        attempts.set(key, { count: 1, resetAt: at + windowMs });
      } else {
        entry.count += 1;
      }
      prune(at);
    },
    clear(key) {
      attempts.delete(key);
    },
  };
};

/** Process-wide failed-login throttle for the single-user instance. */
export const loginThrottle = createLoginThrottle();
