import { createDemoTidalClient } from '@tidal/core';
import { fail, redirect } from '@sveltejs/kit';
import { loadWebConfig } from '../../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../../lib/server/database';
import { dismissImportItem, resolveImportItem } from '../../../lib/server/review';
import { createSettingsContext, createTidalClientFor } from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

interface ReviewCandidate {
  id: string;
  fullTitle: string;
  artists: string[];
  titleOk: boolean;
  artistOk: boolean;
}

const buildReviewContext = async () => {
  const config = loadWebConfig();

  if (config.demoMode) {
    const { storage, dataset } = await getDemoContext();
    return {
      storage,
      tidal: createDemoTidalClient({ dataset, latencyMs: 0 }),
      playlistId: 'demo-playlist',
    };
  }

  const ctx = await createSettingsContext();
  const playlistId = await ctx.storage.getConfig('playlist_id');
  const tidal = await createTidalClientFor(ctx);
  if (!playlistId || !tidal) throw redirect(303, '/setup');
  return { storage: ctx.storage, tidal, playlistId };
};

export const load: PageServerLoad = async () => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();
  const [reviewItems, notfoundItems] = await Promise.all([
    storage.getImportItems('review'),
    storage.getImportItems('notfound'),
  ]);
  const items = [...reviewItems, ...notfoundItems].sort((a, b) => a.id - b.id);

  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    items: items.map((item) => ({
      id: item.id,
      line: item.line,
      status: item.status,
      candidates: JSON.parse(item.candidates) as ReviewCandidate[],
    })),
  };
};

export const actions: Actions = {
  pick: async ({ request }) => {
    const form = await request.formData();
    const itemId = Number(form.get('itemId'));
    const tidalId = String(form.get('tidalId') ?? '');

    if (!Number.isInteger(itemId) || !tidalId) {
      return fail(400, { error: 'Choose one of the candidates first.' });
    }

    const ctx = await buildReviewContext();
    await resolveImportItem(ctx, itemId, tidalId);
    return { resolved: true };
  },

  dismiss: async ({ request }) => {
    const form = await request.formData();
    const itemId = Number(form.get('itemId'));
    if (!Number.isInteger(itemId)) return fail(400, { error: 'Invalid item.' });

    const ctx = await buildReviewContext();
    await dismissImportItem(ctx.storage, itemId);
    return { dismissed: true };
  },
};
