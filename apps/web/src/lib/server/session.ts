import type { Cookies } from '@sveltejs/kit';
import { SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken } from './auth';

/**
 * Issue the signed session cookie. Shared by the login form and the first-run
 * form so both use the same flags; `Secure` is derived from the request URL
 * and the configured origin, because a localhost install runs on plain http
 * but a public origin must never fall back to an insecure cookie when the
 * proxy does not forward the protocol header.
 */
export const startSession = (
  cookies: Cookies,
  url: URL,
  dataDir: string,
  origin?: string,
): void => {
  const secure = url.protocol === 'https:' || Boolean(origin?.startsWith('https://'));
  cookies.set(SESSION_COOKIE, createSessionToken(dataDir), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    secure,
  });
};
