import { fail, redirect } from '@sveltejs/kit';
import { checkPassword, hasStoredPassword } from '../../lib/server/account';
import { verifyPassword } from '../../lib/server/auth';
import { loadWebConfig } from '../../lib/server/config';
import { getLiveStorage } from '../../lib/server/database';
import { loginThrottle } from '../../lib/server/login-throttle';
import { safeNextPath } from '../../lib/server/redirect';
import { startSession } from '../../lib/server/session';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const config = loadWebConfig();
  if (locals.authenticated) throw redirect(303, '/');

  // No password anywhere: the first-run screen owns the instance until one is
  // created, so never render the login form.
  if (!config.authPassword && !(await hasStoredPassword(await getLiveStorage()))) {
    throw redirect(303, '/first-run');
  }

  return { next: safeNextPath(url.searchParams.get('next')) };
};

export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const config = loadWebConfig();
    const clientKey = getClientAddress();
    const waitMs = loginThrottle.retryAfterMs(clientKey);
    const form = await request.formData();
    const password = String(form.get('password') ?? '');
    const next = safeNextPath(String(form.get('next') ?? '/'));

    if (waitMs > 0) {
      const minutes = Math.max(1, Math.ceil(waitMs / 60_000));
      return fail(429, {
        error: `Too many failed attempts. Try again in ${minutes} minute(s).`,
        next,
      });
    }

    const valid = config.authPassword
      ? verifyPassword(password, config.authPassword)
      : await checkPassword(await getLiveStorage(), password);

    if (!valid) {
      loginThrottle.recordFailure(clientKey);
      return fail(400, { error: 'Wrong password', next });
    }

    loginThrottle.clear(clientKey);
    startSession(cookies, url, config.dataDir, config.origin);

    throw redirect(303, next);
  },
};
