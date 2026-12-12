import { fail, redirect } from '@sveltejs/kit';
import {
  createSettingsContext,
  createTidalClientFor,
  loadOnboardingState,
  readTidalTokens,
  savePlaylist,
} from './settings';

export type PlaylistPickerMode = 'setup' | 'settings';

/**
 * Shared load for the playlist picker.
 *
 * `setup` keeps the wizard flow (and sends an onboarded user to the app screen
 * instead of showing "setup" in the header); `settings` is the app-shell page
 * reached from "Change playlist".
 */
export const loadPlaylistPicker = async (url: URL, mode: PlaylistPickerMode) => {
  const ctx = await createSettingsContext();
  if (!(await readTidalTokens(ctx))) throw redirect(303, '/setup');

  const tidal = await createTidalClientFor(ctx);
  if (!tidal) throw redirect(303, '/setup');

  const state = await loadOnboardingState(ctx);
  const change = url.searchParams.has('change');
  if (mode === 'setup' && state.done && !change) {
    throw redirect(303, '/settings/playlist');
  }

  // Not awaited: the page renders the skeleton and streams the list.
  const playlists = tidal.getUserPlaylists().then(
    (list) => ({ playlists: list, error: null }),
    (error: unknown) => ({ playlists: [], error: (error as Error).message }),
  );

  return { selected: state.playlistId, change, playlists };
};

export const savePlaylistFromForm = async (request: Request, mode: PlaylistPickerMode) => {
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

  if (mode === 'settings') throw redirect(303, '/');

  // Changing an already configured playlist returns to the app, not to the
  // history step of the wizard.
  const done = (await ctx.storage.getConfig('onboarding_done')) === 'true';
  throw redirect(303, done ? '/' : '/setup/source');
};
