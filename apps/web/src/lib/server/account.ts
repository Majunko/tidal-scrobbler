import type { Storage } from '@tidal/core';
import { hashPassword, verifyPasswordHash } from './auth';

export const PASSWORD_HASH_KEY = 'auth_password_hash';

/** Shortest password we accept; long enough that guessing is not viable. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

export const hasStoredPassword = async (storage: Storage): Promise<boolean> =>
  Boolean(await storage.getConfig(PASSWORD_HASH_KEY));

/** Hash and store the instance password. Never stores the plaintext. */
export const setPassword = async (storage: Storage, password: string): Promise<void> => {
  await storage.setConfig(PASSWORD_HASH_KEY, await hashPassword(password));
};

export const checkPassword = async (storage: Storage, password: string): Promise<boolean> => {
  const hash = await storage.getConfig(PASSWORD_HASH_KEY);
  return hash ? verifyPasswordHash(password, hash) : false;
};
