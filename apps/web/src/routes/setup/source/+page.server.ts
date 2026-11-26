import { fail, redirect } from '@sveltejs/kit';
import {
  completeOnboarding,
  createSettingsContext,
  loadOnboardingState,
  saveHistorySource,
} from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const ctx = await createSettingsContext();
  const state = await loadOnboardingState(ctx);
  if (!state.playlistId) throw redirect(303, '/setup/playlist');
  return { source: state.source };
};

export const actions: Actions = {
  default: async ({ request }) => {
    const ctx = await createSettingsContext();
    const form = await request.formData();

    const source = String(form.get('source') ?? '');
    const username = String(form.get('username') ?? '').trim();
    const secret = String(form.get('secret') ?? '').trim();

    if (source !== 'lastfm' && source !== 'listenbrainz') {
      return fail(400, { error: 'Choose a listening history source.' });
    }
    if (!username) {
      return fail(400, { error: 'A username is required.' });
    }
    if (source === 'lastfm' && !secret) {
      return fail(400, { error: 'Last.fm needs an API key.' });
    }

    await saveHistorySource(ctx, source, { username, secret: secret || undefined });
    await completeOnboarding(ctx);

    throw redirect(303, '/');
  },
};
