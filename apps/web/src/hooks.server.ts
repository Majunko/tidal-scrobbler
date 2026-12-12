import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, verifySessionToken } from './lib/server/auth';
import { loadWebConfig } from './lib/server/config';

const PUBLIC_PREFIXES = ['/login', '/healthz'];

const isPublic = (path: string): boolean =>
  PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export const handle: Handle = async ({ event, resolve }) => {
  const config = loadWebConfig();
  const hasPassword = Boolean(config.authPassword);

  event.locals.demo = config.demoMode;
  event.locals.authenticated =
    !hasPassword || verifySessionToken(event.cookies.get(SESSION_COOKIE), config.dataDir);

  const path = event.url.pathname;

  // Demo instances must never touch the data volume through the setup flow.
  if (
    config.demoMode &&
    (path === '/callback' || path.startsWith('/setup') || path.startsWith('/settings'))
  ) {
    throw redirect(303, '/');
  }

  if (!event.locals.authenticated && !isPublic(path)) {
    if (path.startsWith('/api/')) {
      return new Response('Unauthorized', { status: 401 });
    }
    const next = `${path}${event.url.search}`;
    throw redirect(303, `/login?next=${encodeURIComponent(next)}`);
  }

  return resolve(event);
};
