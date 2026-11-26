import { fail, redirect } from '@sveltejs/kit';
import {
  createSettingsContext,
  createTidalClientFor,
  loadOnboardingState,
  readTidalTokens,
  savePlaylist,
} from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const ctx = await createSettingsContext();
  if (!(await readTidalTokens(ctx))) throw redirect(303, '/setup');

  const tidal = await createTidalClientFor(ctx);
  if (!tidal) throw redirect(303, '/setup');

  const state = await loadOnboardingState(ctx);
  try {
    return { playlists: await tidal.getUserPlaylists(), selected: state.playlistId, error: null };
  } catch (error) {
    return { playlists: [], selected: state.playlistId, error: (error as Error).message };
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
    throw redirect(303, '/setup/source');
  },
};
