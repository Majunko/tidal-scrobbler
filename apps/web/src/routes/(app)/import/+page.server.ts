import { createDemoTidalClient, parseTrackLine } from '@tidal/core';
import { fail, redirect } from '@sveltejs/kit';
import { loadWebConfig } from '../../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../../lib/server/database';
import { getActiveJobSnapshot, getJobSnapshot, startImportList } from '../../../lib/server/jobs';
import { createSettingsContext, createTidalClientFor } from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

const parseList = (text: string) =>
  text
    .split('\n')
    .map(parseTrackLine)
    .filter((line): line is NonNullable<typeof line> => Boolean(line));

export const load: PageServerLoad = async ({ url }) => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();
  const requested = url.searchParams.get('job');

  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    counts: {
      review: await storage.countImportItems('review'),
      imported: await storage.countImportItems('imported'),
      notfound: await storage.countImportItems('notfound'),
    },
    job: requested ? getJobSnapshot(requested) : getActiveJobSnapshot(),
  };
};

export const actions: Actions = {
  start: async ({ request }) => {
    const form = await request.formData();
    const pasted = String(form.get('list') ?? '');
    const file = form.get('file');

    let text = pasted;
    if (file instanceof File && file.size > 0) {
      text += `\n${await file.text()}`;
    }

    const lines = parseList(text);
    if (!lines.length) {
      return fail(400, {
        error: 'Paste at least one "Name - Artist" line, or upload a text file.',
      });
    }

    const config = loadWebConfig();
    if (config.demoMode) {
      const { storage, dataset } = await getDemoContext();
      const tidal = createDemoTidalClient({ dataset, latencyMs: 120 });
      const job = startImportList({ storage, tidal, playlistId: 'demo-playlist', lines });
      throw redirect(303, `/import?job=${job.id}`);
    }

    const ctx = await createSettingsContext();
    const playlistId = await ctx.storage.getConfig('playlist_id');
    const tidal = await createTidalClientFor(ctx);
    if (!playlistId || !tidal) throw redirect(303, '/setup');

    const job = startImportList({ storage: ctx.storage, tidal, playlistId, lines });
    throw redirect(303, `/import?job=${job.id}`);
  },
};
