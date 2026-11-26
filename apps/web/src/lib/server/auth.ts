import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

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

const sign = (payload: string, secret: Buffer): string =>
  createHmac('sha256', secret).update(payload).digest('base64url');

/** Constant-time password comparison. */
export const verifyPassword = (input: string, expected: string): boolean => {
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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
