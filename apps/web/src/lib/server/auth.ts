import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

const SESSIONS_FILE = 'sessions.json';

// OWASP's interactive-login baseline. Raising N only affects new hashes:
// verifyPasswordHash reads the cost parameters stored in each hash, so old
// hashes (including N=16384) keep working.
const SCRYPT_N = 65536;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;
const MAX_SCRYPT_N = 1 << 20;
const MAX_SCRYPT_R = 32;
const MAX_SCRYPT_P = 16;
const KEY_BYTES = 64;

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem?: number },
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
    try {
      chmodSync(path, 0o600);
    } catch {
      // Read-only mounts cannot be tightened; keep using the key.
    }
  } else {
    secret = randomBytes(32);
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(path, secret.toString('hex'), { mode: 0o600 });
  }
  secretCache.set(dataDir, secret);
  return secret;
};

interface SessionPayload {
  exp: number;
  sid: string;
}

interface SessionRecord {
  sid: string;
  exp: number;
}

const isSessionRecord = (value: unknown): value is SessionRecord => {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.sid === 'string' &&
    record.sid.length > 0 &&
    typeof record.exp === 'number' &&
    Number.isFinite(record.exp)
  );
};

const sessionsPath = (dataDir: string): string => join(dataDir, SESSIONS_FILE);

const readSessions = (dataDir: string, nowMs: number): SessionRecord[] => {
  try {
    const parsed = JSON.parse(readFileSync(sessionsPath(dataDir), 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSessionRecord).filter((record) => record.exp * 1000 > nowMs);
  } catch {
    return [];
  }
};

const writeSessions = (dataDir: string, sessions: SessionRecord[]): void => {
  mkdirSync(dataDir, { recursive: true });
  const path = sessionsPath(dataDir);
  writeFileSync(path, JSON.stringify(sessions), { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Read-only mounts are already handled by the session key file.
  }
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
  try {
    writeSessions(dataDir, []);
  } catch {
    // Key rotation already invalidates every token; stale records are pruned
    // by expiry or on the next login.
  }
};

const sign = (payload: string, secret: Buffer): string =>
  createHmac('sha256', secret).update(payload).digest('base64url');

const signatureValid = (payload: string, signature: string, dataDir: string): boolean => {
  const expected = Buffer.from(sign(payload, loadSecret(dataDir)));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
};

const parsePayload = (payload: string): SessionPayload | null => {
  try {
    const data = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as Partial<SessionPayload>;
    if (typeof data.exp !== 'number' || typeof data.sid !== 'string' || !data.sid) return null;
    return { exp: data.exp, sid: data.sid };
  } catch {
    return null;
  }
};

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
    maxmem: SCRYPT_MAXMEM,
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
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 2 ||
    N > MAX_SCRYPT_N ||
    (N & (N - 1)) !== 0 ||
    r < 1 ||
    r > MAX_SCRYPT_R ||
    p < 1 ||
    p > MAX_SCRYPT_P
  ) {
    return false;
  }

  const salt = Buffer.from(saltRaw, 'base64url');
  const expected = Buffer.from(hashRaw, 'base64url');
  if (!salt.length || !expected.length) return false;

  // scrypt needs roughly 128 * N * r bytes; give it headroom without letting a
  // tampered stored hash allocate unbounded memory.
  const maxmem = 128 * N * r * 2 + 1024 * 1024;
  const derived = await scryptAsync(password, salt, expected.length, { N, r, p, maxmem });
  return derived.length === expected.length && timingSafeEqual(derived, expected);
};

export const createSessionToken = (dataDir: string, now = Date.now()): string => {
  const exp = Math.floor(now / 1000) + SESSION_MAX_AGE;
  const sid = randomBytes(16).toString('base64url');
  const sessions = readSessions(dataDir, now).filter((record) => record.sid !== sid);
  sessions.push({ sid, exp });
  writeSessions(dataDir, sessions);

  const payload = Buffer.from(JSON.stringify({ exp, sid } satisfies SessionPayload)).toString(
    'base64url',
  );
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
  if (!signatureValid(payload, signature, dataDir)) return false;

  const data = parsePayload(payload);
  if (!data || data.exp * 1000 <= now) return false;
  return readSessions(dataDir, now).some(
    (record) => record.sid === data.sid && record.exp === data.exp,
  );
};

/** Remove a session from the server-side store so the cookie stops working. */
export const revokeSessionToken = (
  token: string | undefined,
  dataDir: string,
  now = Date.now(),
): void => {
  if (!token) return;
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !signatureValid(payload, signature, dataDir)) return;

  const data = parsePayload(payload);
  if (!data) return;
  const sessions = readSessions(dataDir, now).filter((record) => record.sid !== data.sid);
  writeSessions(dataDir, sessions);
};
