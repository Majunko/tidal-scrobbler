import { randomBytes, scrypt } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SESSION_MAX_AGE,
  createSessionToken,
  hashPassword,
  revokeSessionToken,
  rotateSessionKey,
  verifyPassword,
  verifyPasswordHash,
  verifySessionToken,
} from '../src/lib/server/auth';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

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

  it('hashes with the current scrypt cost and still verifies old hashes', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored.startsWith('scrypt$65536$8$1$')).toBe(true);

    const salt = randomBytes(16);
    const derived = await scryptAsync('legacy horse battery', salt, 64, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
    const legacy = [
      'scrypt',
      16384,
      8,
      1,
      salt.toString('base64url'),
      derived.toString('base64url'),
    ].join('$');

    expect(await verifyPasswordHash('legacy horse battery', legacy)).toBe(true);
    expect(await verifyPasswordHash('wrong', legacy)).toBe(false);
  });

  it('rejects malformed stored hash instead of throwing', async () => {
    expect(await verifyPasswordHash('anything', '')).toBe(false);
    expect(await verifyPasswordHash('anything', 'scrypt$1$2$3$4')).toBe(false);
    expect(await verifyPasswordHash('anything', 'bcrypt$1$1$1$salt$hash')).toBe(false);
    expect(await verifyPasswordHash('anything', 'scrypt$999999999$8$1$c2FsdA$aGFzaA')).toBe(false);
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

  it('keeps several sessions valid at once', () => {
    const first = createSessionToken(dataDir);
    const second = createSessionToken(dataDir);
    expect(verifySessionToken(first, dataDir)).toBe(true);
    expect(verifySessionToken(second, dataDir)).toBe(true);
  });

  it('revokes one session without touching the others', () => {
    const first = createSessionToken(dataDir);
    const second = createSessionToken(dataDir);

    revokeSessionToken(first, dataDir);

    expect(verifySessionToken(first, dataDir)).toBe(false);
    expect(verifySessionToken(second, dataDir)).toBe(true);
  });

  it('rejects a correctly signed token whose session was not registered', () => {
    const token = createSessionToken(dataDir);
    revokeSessionToken(token, dataDir);
    expect(verifySessionToken(token, dataDir)).toBe(false);
    // Revoking a junk token is a no-op.
    expect(() => revokeSessionToken('not.a.valid-token', dataDir)).not.toThrow();
  });

  it('tightens the permissions of an existing session key', () => {
    const keyPath = join(dataDir, 'session.key');
    writeFileSync(keyPath, randomBytes(32).toString('hex'), { mode: 0o644 });
    chmodSync(keyPath, 0o644);

    createSessionToken(dataDir);

    expect(statSync(keyPath).mode & 0o777).toBe(0o600);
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
    createSessionToken(dataDir); // creates session.key and sessions.json
    const keyPath = join(dataDir, 'session.key');
    const before = readFileSync(keyPath, 'utf8');

    rotateSessionKey(dataDir);

    expect(readFileSync(keyPath, 'utf8')).not.toBe(before);
  });

  it('invalidates the previous session store on rotation', () => {
    const oldToken = createSessionToken(dataDir);
    rotateSessionKey(dataDir);
    expect(verifySessionToken(oldToken, dataDir)).toBe(false);
    expect(verifySessionToken(createSessionToken(dataDir), dataDir)).toBe(true);
  });
});
