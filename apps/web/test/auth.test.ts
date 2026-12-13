import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SESSION_MAX_AGE,
  createSessionToken,
  hashPassword,
  rotateSessionKey,
  verifyPassword,
  verifyPasswordHash,
  verifySessionToken,
} from '../src/lib/server/auth';

let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'tidal-auth-'));
});

describe('verifyPassword', () => {
  it('accepts the exact password', () => {
    expect(verifyPassword('correct horse', 'correct horse')).toBe(true);
  });

  it('rejects a different password', () => {
    expect(verifyPassword('nope', 'correct horse')).toBe(false);
  });

  it('rejects a prefix of the password', () => {
    expect(verifyPassword('correct', 'correct horse')).toBe(false);
  });
});

describe('password hashing', () => {
  it('verifies the password it hashed', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(await verifyPasswordHash('correct horse battery', stored)).toBe(true);
  });

  it('rejects a different password', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(await verifyPasswordHash('nope', stored)).toBe(false);
  });

  it('never stores the plaintext', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored).not.toContain('correct horse battery');
    expect(stored.startsWith('scrypt$')).toBe(true);
  });

  it('salts each hash, so the same password hashes differently', async () => {
    const first = await hashPassword('correct horse battery');
    const second = await hashPassword('correct horse battery');
    expect(first).not.toBe(second);
    expect(await verifyPasswordHash('correct horse battery', first)).toBe(true);
    expect(await verifyPasswordHash('correct horse battery', second)).toBe(true);
  });

  it('rejects a malformed stored hash instead of throwing', async () => {
    expect(await verifyPasswordHash('anything', '')).toBe(false);
    expect(await verifyPasswordHash('anything', 'scrypt$1$2$3$4')).toBe(false);
    expect(await verifyPasswordHash('anything', 'bcrypt$1$1$1$salt$hash')).toBe(false);
  });
});

describe('session tokens', () => {
  it('round-trips a valid token', () => {
    const token = createSessionToken(dataDir);
    expect(verifySessionToken(token, dataDir)).toBe(true);
  });

  it('rejects a missing token', () => {
    expect(verifySessionToken(undefined, dataDir)).toBe(false);
    expect(verifySessionToken('', dataDir)).toBe(false);
  });

  it('rejects a tampered payload', () => {
    const token = createSessionToken(dataDir);
    const [payload, signature] = token.split('.');
    const tampered = `${payload}x.${signature}`;
    expect(verifySessionToken(tampered, dataDir)).toBe(false);
  });

  it('rejects a tampered signature', () => {
    const token = createSessionToken(dataDir);
    const [payload, signature] = token.split('.');
    expect(verifySessionToken(`${payload}.${signature}x`, dataDir)).toBe(false);
  });

  it('rejects a token signed with another secret', () => {
    const otherDir = mkdtempSync(join(tmpdir(), 'tidal-auth-'));
    expect(verifySessionToken(createSessionToken(otherDir), dataDir)).toBe(false);
  });

  it('expires after the TTL', () => {
    const token = createSessionToken(dataDir, 0);
    expect(verifySessionToken(token, dataDir, 0)).toBe(true);
    expect(verifySessionToken(token, dataDir, (SESSION_MAX_AGE + 1) * 1000)).toBe(false);
  });

  it('reuses the same key across calls', () => {
    const first = createSessionToken(dataDir);
    const second = createSessionToken(dataDir);
    expect(first.split('.')[1]).toBe(second.split('.')[1]);
  });
});

describe('rotateSessionKey', () => {
  it('invalidates every token signed with the previous key', () => {
    const token = createSessionToken(dataDir);
    rotateSessionKey(dataDir);

    expect(verifySessionToken(token, dataDir)).toBe(false);
  });

  it('keeps the instance usable with freshly issued tokens', () => {
    rotateSessionKey(dataDir);
    const token = createSessionToken(dataDir);

    expect(verifySessionToken(token, dataDir)).toBe(true);
  });

  it('rewrites the key file, so the rotation survives a restart', () => {
    createSessionToken(dataDir); // creates session.key on first use
    const keyPath = join(dataDir, 'session.key');
    const before = readFileSync(keyPath, 'utf8');

    rotateSessionKey(dataDir);

    expect(readFileSync(keyPath, 'utf8')).not.toBe(before);
  });
});
