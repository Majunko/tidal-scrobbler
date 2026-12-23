import { redirect } from '@sveltejs/kit';
import { SESSION_COOKIE, revokeSessionToken } from '../../lib/server/auth';
import { loadWebConfig } from '../../lib/server/config';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
  const config = loadWebConfig();
  const token = cookies.get(SESSION_COOKIE);
  if (token) {
    try {
      revokeSessionToken(token, config.dataDir);
    } catch (error) {
      console.error('Could not revoke session:', (error as Error).message);
    }
  }

  cookies.delete(SESSION_COOKIE, { path: '/' });
  throw redirect(303, '/login');
};
