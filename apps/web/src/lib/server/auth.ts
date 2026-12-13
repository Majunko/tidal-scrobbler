import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_BYTES = 64;

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

const secretCache = new Map<string, Buffer>();

/** Load (or create) the HMAC key used to sign session cookies. */
const loadSecret = (dataDir: string): Buffer => {
  const cached = secretCache.get(dataDir);
  if (cached) return cached;

  const path = join(dataDir, 'session.key');
  let secret: Buffer;
  if (existsSync(path)) {
    secret = Buffer.from(readFileSync(path, 'utf8').trim(), 'hex');
  } else {
    secret = randomBytes(32);
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(path, secret.toString('hex'), { mode: 0o600 });
  }
  secretCache.set(dataDir, secret);
  return secret;
};

/**
 * Replace the cookie-signing key. Every session token issued with the old key
 * stops verifying, which is what a password change should do: other browsers
 * are signed out, and the caller re-issues a fresh cookie for itself.
 */
export const rotateSessionKey = (dataDir: string): void => {
  const secret = randomBytes(32);
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'session.key'), secret.toString('hex'), { mode: 0o600 });
  secretCache.set(dataDir, secret);
};

const sign = (payload: string, secret: Buffer): string =>
  createHmac('sha256', secret).update(payload).digest('base64url');

/** Constant-time password comparison. */
export const verifyPassword = (input: string, expected: string): boolean => {
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

/**
 * scrypt hash for the password created on first run:
 * `scrypt$N$r$p$<salt>$<hash>` (base64url). Salted per password, so two hashes
 * of the same password differ.
 */
export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_BYTES, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64url'),
    derived.toString('base64url'),
  ].join('$');
};

export const verifyPasswordHash = async (password: string, stored: string): Promise<boolean> => {
  const [scheme, nRaw, rRaw, pRaw, saltRaw, hashRaw] = stored.split('$');
  if (scheme !== 'scrypt' || !nRaw || !rRaw || !pRaw || !saltRaw || !hashRaw) return false;

  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  const salt = Buffer.from(saltRaw, 'base64url');
  const expected = Buffer.from(hashRaw, 'base64url');
  if (!salt.length || !expected.length) return false;

  const derived = await scryptAsync(password, salt, expected.length, { N, r, p });
  return derived.length === expected.length && timingSafeEqual(derived, expected);
};

export const createSessionToken = (dataDir: string, now = Date.now()): string => {
  const expiresAt = Math.floor(now / 1000) + SESSION_MAX_AGE;
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt })).toString('base64url');
  return `${payload}.${sign(payload, loadSecret(dataDir))}`;
};

export const verifySessionToken = (
  token: string | undefined,
  dataDir: string,
  now = Date.now(),
): boolean => {
  if (!token) return false;

  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;

  const expected = sign(payload, loadSecret(dataDir));
  const expectedBuffer = Buffer.from(expected);
  const signatureBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== signatureBuffer.length) return false;
  if (!timingSafeEqual(expectedBuffer, signatureBuffer)) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    return typeof data.exp === 'number' && data.exp * 1000 > now;
  } catch {
    return false;
  }
};
