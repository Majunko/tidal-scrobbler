import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export interface SecretBox {
  encrypt(plaintext: string): string;
  decrypt(payload: string): string;
}

/**
 * AES-256-GCM box for values that must not sit in plaintext on disk (Tidal
 * refresh tokens, a user's Last.fm key, the client secret).
 *
 * Payload format: `v1.<iv>.<tag>.<ciphertext>`, all base64url.
 */
export const createSecretBox = (key: Buffer): SecretBox => {
  if (key.length !== KEY_BYTES) {
    throw new Error(`secret box key must be ${KEY_BYTES} bytes, got ${key.length}`);
  }

  return {
    encrypt(plaintext) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [
        VERSION,
        iv.toString('base64url'),
        tag.toString('base64url'),
        ciphertext.toString('base64url'),
      ].join('.');
    },

    decrypt(payload) {
      const parts = String(payload).split('.');
      if (parts.length !== 4 || parts[0] !== VERSION) {
        throw new Error('invalid secret payload');
      }
      const [, iv, tag, ciphertext] = parts as [string, string, string, string];
      const ivBuffer = Buffer.from(iv, 'base64url');
      const tagBuffer = Buffer.from(tag, 'base64url');
      if (ivBuffer.length !== IV_BYTES || tagBuffer.length !== TAG_BYTES) {
        throw new Error('invalid secret payload');
      }

      const decipher = createDecipheriv('aes-256-gcm', key, ivBuffer);
      decipher.setAuthTag(tagBuffer);
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    },
  };
};

/**
 * Read a 32-byte key from `path`, creating it with mode 600 when missing.
 *
 * Losing the file means re-authorising Tidal, which is recoverable; storing the
 * key outside the data volume would not be.
 */
export const loadOrCreateKey = (path: string, now = randomBytes): Buffer => {
  if (existsSync(path)) {
    const key = Buffer.from(readFileSync(path, 'utf8').trim(), 'hex');
    if (key.length !== KEY_BYTES) throw new Error(`invalid key file: ${path}`);
    try {
      chmodSync(path, 0o600);
    } catch {
      // Read-only mounts cannot be tightened; keep using the key.
    }
    return key;
  }

  const key = now(KEY_BYTES);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, key.toString('hex'), { mode: 0o600 });
  return key;
};

/** Constant-time string comparison for OAuth state values. */
export const timingSafeEqualString = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
};
