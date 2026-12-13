import { fail, redirect } from '@sveltejs/kit';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  hasStoredPassword,
  setPassword,
} from '../../lib/server/account';
import { loadWebConfig } from '../../lib/server/config';
import { getLiveStorage } from '../../lib/server/database';
import { startSession } from '../../lib/server/session';
import { verifySetupToken } from '../../lib/server/setup-token';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const config = loadWebConfig();
  if (config.demoMode || config.authPassword || locals.authenticated) {
    throw redirect(303, '/');
  }

  if (await hasStoredPassword(await getLiveStorage())) {
    throw redirect(303, '/login');
  }

  return { minLength: MIN_PASSWORD_LENGTH, maxLength: MAX_PASSWORD_LENGTH };
};

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
    const config = loadWebConfig();
    if (config.demoMode || config.authPassword) throw redirect(303, '/');

    const storage = await getLiveStorage();
    // Two admins could open the page at once; whoever is second must not
    // silently overwrite the password the first one created.
    if (await hasStoredPassword(storage)) throw redirect(303, '/login');

    const form = await request.formData();
    const token = String(form.get('token') ?? '').trim();
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirm') ?? '');

    if (!token) {
      return fail(400, { error: 'Paste the setup token from the server log.' });
    }

    if (!verifySetupToken(config, token)) {
      return fail(400, { error: 'That setup token is not valid.' });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at most ${MAX_PASSWORD_LENGTH} characters.` });
    }

    if (password !== confirm) {
      return fail(400, { error: 'The two passwords do not match.' });
    }

    await setPassword(storage, password);
    startSession(cookies, url, config.dataDir);

    throw redirect(303, '/');
  },
};
