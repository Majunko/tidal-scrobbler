import type { Cookies } from '@sveltejs/kit';
import { SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken } from './auth';

/**
 * Issue the signed session cookie. Shared by the login form and the first-run
 * form so both use the same flags; `Secure` is derived from the request URL
 * instead of hardcoded, because a localhost install runs on plain http.
 */
export const startSession = (cookies: Cookies, url: URL, dataDir: string): void => {
  cookies.set(SESSION_COOKIE, createSessionToken(dataDir), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    secure: url.protocol === 'https:',
  });
};
