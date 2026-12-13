import type { Storage } from '@tidal/core';
import { hasStoredPassword } from './account';

let cached: boolean | null = null;

/**
 * `hasStoredPassword` is checked on every request that has no session cookie.
 * Keep the answer in memory so Postgres does not see a query per request.
 */
export const getCachedHasPassword = async (storage: Storage): Promise<boolean> => {
  if (cached === null) cached = await hasStoredPassword(storage);
  return cached;
};

export const setCachedHasPassword = (value: boolean): void => {
  cached = value;
};

export const invalidatePasswordCache = (): void => {
  cached = null;
};
