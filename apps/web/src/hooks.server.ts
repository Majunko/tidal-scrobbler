import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { hasStoredPassword } from './lib/server/account';
import { SESSION_COOKIE, verifySessionToken } from './lib/server/auth';
import { loadWebConfig } from './lib/server/config';
import { getLiveStorage } from './lib/server/database';
import { setupToken } from './lib/server/setup-token';

const PUBLIC_PREFIXES = ['/login', '/healthz'];

const isPublic = (path: string): boolean =>
  PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export const handle: Handle = async ({ event, resolve }) => {
  const config = loadWebConfig();
  const path = event.url.pathname;

  event.locals.demo = config.demoMode;

  // Demo instances are public and must never touch the data volume through the
  // setup/settings flows.
  if (config.demoMode) {
    event.locals.authenticated = true;
    if (
      path === '/callback' ||
      path === '/first-run' ||
      path === '/beatport' ||
      path.startsWith('/setup') ||
      path.startsWith('/settings')
    ) {
      throw redirect(303, '/');
    }
    return resolve(event);
  }

  let needsSetup = false;
  let authenticated = false;

  if (config.authPassword) {
    authenticated = verifySessionToken(event.cookies.get(SESSION_COOKIE), config.dataDir);
  } else {
    const storage = await getLiveStorage();
    if (await hasStoredPassword(storage)) {
      authenticated = verifySessionToken(event.cookies.get(SESSION_COOKIE), config.dataDir);
    } else {
      needsSetup = true;
    }
  }

  event.locals.authenticated = authenticated;

  if (needsSetup) {
    // Print the token before the redirect, so it is already in the container
    // log by the time the first-run page asks for it.
    setupToken(config);
    if (path !== '/first-run' && path !== '/healthz') throw redirect(303, '/first-run');
    return resolve(event);
  }

  if (path === '/first-run') throw redirect(303, '/');

  if (!authenticated && !isPublic(path)) {
    if (path.startsWith('/api/')) {
      return new Response('Unauthorized', { status: 401 });
    }
    const next = `${path}${event.url.search}`;
    throw redirect(303, `/login?next=${encodeURIComponent(next)}`);
  }

  return resolve(event);
};
