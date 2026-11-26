import { fail, redirect } from '@sveltejs/kit';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  verifyPassword,
} from '../../lib/server/auth';
import { loadWebConfig } from '../../lib/server/config';
import type { Actions, PageServerLoad } from './$types';

/** Only allow same-origin relative paths, to avoid an open redirect. */
const safeNext = (value: string | null | undefined): string => {
  const next = value ?? '/';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
};

export const load: PageServerLoad = async ({ locals, url }) => {
  const config = loadWebConfig();
  if (!config.authPassword || locals.authenticated) throw redirect(303, '/');
  return { next: safeNext(url.searchParams.get('next')) };
};

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
    const config = loadWebConfig();
    const form = await request.formData();
    const password = String(form.get('password') ?? '');

    if (!config.authPassword || !verifyPassword(password, config.authPassword)) {
      return fail(400, {
        error: 'Wrong password',
        next: safeNext(String(form.get('next') ?? '/')),
      });
    }

    cookies.set(SESSION_COOKIE, createSessionToken(config.dataDir), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE,
      secure: url.protocol === 'https:',
    });

    throw redirect(303, safeNext(String(form.get('next') ?? '/')));
  },
};
