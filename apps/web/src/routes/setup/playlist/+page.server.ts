import { fail, redirect } from '@sveltejs/kit';
import {
  createSettingsContext,
  createTidalClientFor,
  loadOnboardingState,
  readTidalTokens,
  savePlaylist,
} from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const ctx = await createSettingsContext();
  if (!(await readTidalTokens(ctx))) throw redirect(303, '/setup');

  const tidal = await createTidalClientFor(ctx);
  if (!tidal) throw redirect(303, '/setup');

  const state = await loadOnboardingState(ctx);
  const change = url.searchParams.has('change');

  try {
    return {
      playlists: await tidal.getUserPlaylists(),
      selected: state.playlistId,
      error: null,
      change,
    };
  } catch (error) {
    return {
      playlists: [],
      selected: state.playlistId,
      error: (error as Error).message,
      change,
    };
  }
};

export const actions: Actions = {
  default: async ({ request }) => {
    const ctx = await createSettingsContext();
    const form = await request.formData();
    const playlistId = String(form.get('playlistId') ?? '');

    if (!playlistId) return fail(400, { error: 'Pick a playlist.' });

    const tidal = await createTidalClientFor(ctx);
    if (!tidal) throw redirect(303, '/setup');

    const playlists = await tidal.getUserPlaylists();
    const playlist = playlists.find((entry) => entry.id === playlistId);
    if (!playlist) return fail(400, { error: 'That playlist no longer exists.' });

    await savePlaylist(ctx, playlist.id, playlist.title);

    // Changing an already configured playlist should return to the app, not
    // restart the wizard at the history step.
    const done = (await ctx.storage.getConfig('onboarding_done')) === 'true';
    throw redirect(303, done ? '/' : '/setup/source');
  },
};
