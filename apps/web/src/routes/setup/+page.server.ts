import { fail } from '@sveltejs/kit';
import {
  createSettingsContext,
  loadOnboardingState,
  saveTidalCredentials,
} from '../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const ctx = await createSettingsContext();
  return { state: await loadOnboardingState(ctx) };
};

export const actions: Actions = {
  default: async ({ request }) => {
    const ctx = await createSettingsContext();
    const form = await request.formData();
    const clientId = String(form.get('clientId') ?? '').trim();
    const clientSecret = String(form.get('clientSecret') ?? '').trim();

    if (!clientId || !clientSecret) {
      return fail(400, { error: 'Client ID and client secret are both required.' });
    }

    await saveTidalCredentials(ctx, clientId, clientSecret);
    return { saved: true };
  },
};
