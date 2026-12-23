import { existsSync } from 'node:fs';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { loadWebConfig } from './lib/server/config';
import { getLiveStorage } from './lib/server/database';
import { getCachedHasPassword } from './lib/server/password-cache';
import { SESSION_COOKIE, verifySessionToken } from './lib/server/auth';
import { setupToken } from './lib/server/setup-token';

const PUBLIC_PREFIXES = ['/login', '/healthz'];

const isPublic = (path: string): boolean =>
  PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

// Keep this instance out of search engines and AI crawlers. `robots.txt` and
// the <meta> tags in app.html cover cooperative crawlers; this header covers
// every dynamic response, including ones they fetch directly.
const RESPONSE_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Permitted-Cross-Domain-Policies': 'none',
  // Baseline directives only: SvelteKit hydrates with inline scripts, so
  // script/style sources are left to the app; these still lock down plugins,
  // base URLs, form targets and framing.
  'Content-Security-Policy':
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // Ignored by browsers on plain http; enforced when served over TLS.
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
} as const;

const withNoIndex = (response: Response): Response => {
  for (const [name, value] of Object.entries(RESPONSE_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
};

export const handle: Handle = async ({ event, resolve }) => {
  const config = loadWebConfig();
  const path = event.url.pathname;

  event.locals.demo = config.demoMode;

  // The health endpoint reports the database state itself; do not block it
  // behind the login/setup flow (a monitor must be able to see a 503).
  if (path === '/healthz') return withNoIndex(await resolve(event));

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
    return withNoIndex(await resolve(event));
  }

  let needsSetup = false;
  let authenticated = false;

  try {
    if (config.authPassword) {
      authenticated = verifySessionToken(event.cookies.get(SESSION_COOKIE), config.dataDir);
    } else {
      // A brand-new SQLite install has no file yet: do not create an empty
      // database before the admin has chosen a backend on the first-run screen.
      const freshSqlite =
        config.dbBackend === 'sqlite' &&
        config.backendSource === 'default' &&
        !existsSync(config.databasePath);
      // `DB_BACKEND=postgres` without a URL is a configuration state the
      // first-run screen can fix; do not turn it into a 503.
      const missingPostgresUrl = config.dbBackend === 'postgres' && !config.databaseUrl;

      if (freshSqlite || missingPostgresUrl) {
        needsSetup = true;
      } else {
        const storage = await getLiveStorage();
        if (await getCachedHasPassword(storage)) {
          authenticated = verifySessionToken(event.cookies.get(SESSION_COOKIE), config.dataDir);
        } else {
          needsSetup = true;
        }
      }
    }
  } catch (error) {
    console.error('Database unavailable:', (error as Error).message);
    return withNoIndex(
      new Response('Database unavailable. Check the server log and the database connection.\n', {
        status: 503,
        headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
      }),
    );
  }

  event.locals.authenticated = authenticated;

  if (needsSetup) {
    // Print the token before the redirect, so it is already in the container
    // log by the time the first-run page asks for it.
    setupToken(config);
    if (path !== '/first-run') throw redirect(303, '/first-run');
    return withNoIndex(await resolve(event));
  }

  if (path === '/first-run') throw redirect(303, '/');

  if (!authenticated && !isPublic(path)) {
    if (path.startsWith('/api/')) {
      return withNoIndex(new Response('Unauthorized', { status: 401 }));
    }
    const next = `${path}${event.url.search}`;
    throw redirect(303, `/login?next=${encodeURIComponent(next)}`);
  }

  return withNoIndex(await resolve(event));
};
