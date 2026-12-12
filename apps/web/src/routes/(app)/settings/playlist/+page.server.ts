import { loadPlaylistPicker, savePlaylistFromForm } from '../../../../lib/server/playlist-picker';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => loadPlaylistPicker(url, 'settings');

export const actions: Actions = {
  default: async ({ request }) => savePlaylistFromForm(request, 'settings'),
};
