import { fail } from '@sveltejs/kit';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  checkPassword,
  setPassword,
} from '../../../lib/server/account';
import { rotateSessionKey } from '../../../lib/server/auth';
import { loadWebConfig } from '../../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../../lib/server/database';
import { startSession } from '../../../lib/server/session';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();

  return {
    // With AUTH_PASSWORD the hash in the database is ignored, so editing it
    // here would silently do nothing.
    managedByEnv: Boolean(config.authPassword),
    playlistName: await storage.getConfig('playlist_name'),
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
  };
};

export const actions: Actions = {
  password: async ({ request, cookies, url }) => {
    const config = loadWebConfig();
    if (config.demoMode) {
      return fail(403, { error: 'The demo does not have a password.' });
    }
    if (config.authPassword) {
      return fail(400, {
        error: 'This instance reads the password from AUTH_PASSWORD. Change it there and restart.',
      });
    }

    const storage = await getLiveStorage();
    const form = await request.formData();
    const current = String(form.get('current') ?? '');
    const next = String(form.get('next') ?? '');
    const confirm = String(form.get('confirm') ?? '');

    if (!(await checkPassword(storage, current))) {
      return fail(400, { error: 'The current password is wrong.' });
    }

    if (next.length < MIN_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (next.length > MAX_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at most ${MAX_PASSWORD_LENGTH} characters.` });
    }

    if (next !== confirm) {
      return fail(400, { error: 'The two passwords do not match.' });
    }

    if (await checkPassword(storage, next)) {
      return fail(400, { error: 'Choose a password different from the current one.' });
    }

    await setPassword(storage, next);
    // Sign out every other browser: the old cookie-signing key stops working.
    rotateSessionKey(config.dataDir);
    startSession(cookies, url, config.dataDir);

    return { success: 'Password updated. Other sessions were signed out.' };
  },
};
