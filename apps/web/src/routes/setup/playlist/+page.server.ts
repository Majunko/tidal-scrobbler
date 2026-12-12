import { loadPlaylistPicker, savePlaylistFromForm } from '../../../lib/server/playlist-picker';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => loadPlaylistPicker(url, 'setup');

export const actions: Actions = {
  default: async ({ request }) => savePlaylistFromForm(request, 'setup'),
};
