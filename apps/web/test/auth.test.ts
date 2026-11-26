import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SESSION_MAX_AGE,
  createSessionToken,
  verifyPassword,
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
