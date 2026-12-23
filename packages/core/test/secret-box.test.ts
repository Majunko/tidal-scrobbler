import { randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSecretBox, loadOrCreateKey, timingSafeEqualString } from '../src/index.js';

const key = () => randomBytes(32);

describe('createSecretBox', () => {
  it('round-trips a plaintext value', () => {
    const box = createSecretBox(key());
    const sealed = box.encrypt('refresh-token-123');
    expect(sealed).toMatch(/^v1\./);
    expect(box.decrypt(sealed)).toBe('refresh-token-123');
  });

  it('produces a different ciphertext every time', () => {
    const box = createSecretBox(key());
    expect(box.encrypt('same')).not.toBe(box.encrypt('same'));
  });

  it('rejects a tampered payload', () => {
    const box = createSecretBox(key());
    const sealed = box.encrypt('secret');
    const parts = sealed.split('.');

    // Flip a ciphertext byte. Appending a character would not work: base64url
    // decoding ignores trailing bits, so the bytes could stay identical.
    const ciphertext = Buffer.from(parts[3] as string, 'base64url');
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 0xff;
    parts[3] = ciphertext.toString('base64url');

    expect(() => box.decrypt(parts.join('.'))).toThrow();
  });

  it('rejects a payload sealed with another key', () => {
    const sealed = createSecretBox(key()).encrypt('secret');
    expect(() => createSecretBox(key()).decrypt(sealed)).toThrow();
  });

  it('rejects malformed payloads', () => {
    const box = createSecretBox(key());
    expect(() => box.decrypt('nope')).toThrow(/invalid secret payload/);
    expect(() => box.decrypt('v2.a.b.c')).toThrow(/invalid secret payload/);
  });

  it('rejects keys of the wrong length', () => {
    expect(() => createSecretBox(Buffer.alloc(16))).toThrow(/32 bytes/);
  });

  it('handles unicode', () => {
    const box = createSecretBox(key());
    expect(box.decrypt(box.encrypt('Kölsch · 東京'))).toBe('Kölsch · 東京');
  });
});

describe('loadOrCreateKey', () => {
  it('creates a 32-byte key with mode 600 and reuses it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tidal-key-'));
    const path = join(dir, 'secret.key');

    const first = loadOrCreateKey(path);
    expect(first).toHaveLength(32);
    expect(statSync(path).mode & 0o777).toBe(0o600);

    const second = loadOrCreateKey(path);
    expect(second.equals(first)).toBe(true);
    expect(readFileSync(path, 'utf8')).toBe(first.toString('hex'));
  });

  it('tightens the permissions of an existing key file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tidal-key-'));
    const path = join(dir, 'loose.key');
    writeFileSync(path, randomBytes(32).toString('hex'), { mode: 0o644 });
    chmodSync(path, 0o644);

    loadOrCreateKey(path);

    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('rejects a corrupted key file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tidal-key-'));
    const path = join(dir, 'bad.key');
    loadOrCreateKey(path);
    writeFileSync(path, 'not-hex');
    expect(() => loadOrCreateKey(path)).toThrow(/invalid key file/);
  });
});

describe('timingSafeEqualString', () => {
  it('compares equal strings', () => {
    expect(timingSafeEqualString('abc', 'abc')).toBe(true);
  });

  it('rejects different strings and lengths', () => {
    expect(timingSafeEqualString('abc', 'abd')).toBe(false);
    expect(timingSafeEqualString('abc', 'ab')).toBe(false);
  });
});
