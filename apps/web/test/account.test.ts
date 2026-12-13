import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteStorage, type Storage } from '@tidal/core';
import { checkPassword, hasStoredPassword, setPassword } from '../src/lib/server/account';
import { hashPassword, verifyPasswordHash } from '../src/lib/server/auth';

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
});

afterEach(async () => {
  await storage.close();
});

describe('instance account', () => {
  it('starts without a password', async () => {
    expect(await hasStoredPassword(storage)).toBe(false);
  });

  it('stores a hash, not the password', async () => {
    await setPassword(storage, 'correct horse battery');
    const stored = await storage.getConfig('auth_password_hash');

    expect(stored).toBeTruthy();
    expect(stored).not.toContain('correct horse battery');
    expect(await hasStoredPassword(storage)).toBe(true);
  });

  it('accepts the password it stored and rejects another', async () => {
    await setPassword(storage, 'correct horse battery');

    expect(await checkPassword(storage, 'correct horse battery')).toBe(true);
    expect(await checkPassword(storage, 'correct horse batter')).toBe(false);
    expect(await checkPassword(storage, '')).toBe(false);
  });

  it('refuses to log in when no password is stored', async () => {
    expect(await checkPassword(storage, '')).toBe(false);
    expect(await checkPassword(storage, 'anything')).toBe(false);
  });

  it('replaces the password on a second set', async () => {
    await setPassword(storage, 'first password');
    await setPassword(storage, 'second password');

    expect(await checkPassword(storage, 'first password')).toBe(false);
    expect(await checkPassword(storage, 'second password')).toBe(true);
  });
});

describe('stored hash parsing', () => {
  it('rejects a truncated hash', async () => {
    const stored = await hashPassword('correct horse battery');
    const [scheme, n, r, p, salt] = stored.split('$');

    expect(
      await verifyPasswordHash('correct horse battery', `${scheme}$${n}$${r}$${p}$${salt}`),
    ).toBe(false);
  });
});
