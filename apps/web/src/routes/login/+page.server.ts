import { fail, redirect } from '@sveltejs/kit';
import { checkPassword, hasStoredPassword } from '../../lib/server/account';
import { verifyPassword } from '../../lib/server/auth';
import { loadWebConfig } from '../../lib/server/config';
import { getLiveStorage } from '../../lib/server/database';
import { startSession } from '../../lib/server/session';
import type { Actions, PageServerLoad } from './$types';

/** Only allow same-origin relative paths, to avoid an open redirect. */
const safeNext = (value: string | null | undefined): string => {
  const next = value ?? '/';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
};

export const load: PageServerLoad = async ({ locals, url }) => {
  const config = loadWebConfig();
  if (locals.authenticated) throw redirect(303, '/');

  // No password anywhere: the first-run screen owns the instance until one is
  // created, so never render the login form.
  if (!config.authPassword && !(await hasStoredPassword(await getLiveStorage()))) {
    throw redirect(303, '/first-run');
  }

  return { next: safeNext(url.searchParams.get('next')) };
};

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
    const config = loadWebConfig();
    const form = await request.formData();
    const password = String(form.get('password') ?? '');
    const next = safeNext(String(form.get('next') ?? '/'));

    const valid = config.authPassword
      ? verifyPassword(password, config.authPassword)
      : await checkPassword(await getLiveStorage(), password);

    if (!valid) {
      return fail(400, { error: 'Wrong password', next });
    }

    startSession(cookies, url, config.dataDir);

    throw redirect(303, next);
  },
};
