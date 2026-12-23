import { parseBeatportUrls } from '@tidal/core';
import { fail, redirect } from '@sveltejs/kit';
import {
  createBeatportClientFor,
  getBeatportCredentials,
  loadBeatportUrls,
  saveBeatportCredentials,
  saveBeatportUrls,
} from '../../../lib/server/beatport';
import { loadWebConfig } from '../../../lib/server/config';
import { getActiveJobSnapshot, getJobSnapshot, startBeatportJob } from '../../../lib/server/jobs';
import { countReviewQueue } from '../../../lib/server/review';
import { createSettingsContext, createTidalClientFor } from '../../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const config = loadWebConfig();
  const ctx = await createSettingsContext();
  const requested = url.searchParams.get('job');

  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    configured: Boolean(await getBeatportCredentials(ctx)),
    urls: (await loadBeatportUrls(ctx)).join('\n'),
    reviewCount: await countReviewQueue(ctx.storage),
    job: requested ? getJobSnapshot(requested) : getActiveJobSnapshot(),
  };
};

export const actions: Actions = {
  credentials: async ({ request }) => {
    const config = loadWebConfig();
    if (config.demoMode) {
      return fail(403, { error: 'The demo cannot sign in to Beatport.' });
    }

    const form = await request.formData();
    const username = String(form.get('username') ?? '').trim();
    const password = String(form.get('password') ?? '');

    if (!username || !password) {
      return fail(400, { error: 'Enter your Beatport username and password.' });
    }

    const ctx = await createSettingsContext();
    await saveBeatportCredentials(ctx, username, password);

    return { success: 'Beatport login saved. It is stored encrypted in your database.' };
  },

  start: async ({ request }) => {
    const config = loadWebConfig();
    if (config.demoMode) {
      return fail(403, { error: 'The demo cannot call Beatport.' });
    }

    const form = await request.formData();
    const parsed = parseBeatportUrls(String(form.get('urls') ?? ''));

    if (!parsed.urls.length) {
      return fail(400, {
        error:
          'Add at least one Beatport top-100 URL, e.g. https://www.beatport.com/genre/techno/6/top-100',
      });
    }

    const ctx = await createSettingsContext();
    await saveBeatportUrls(ctx, parsed.urls);

    const beatport = await createBeatportClientFor(ctx);
    if (!beatport) {
      return fail(400, { error: 'Save your Beatport login first.' });
    }

    const playlistId = await ctx.storage.getConfig('playlist_id');
    const tidal = await createTidalClientFor(ctx);
    if (!playlistId || !tidal) throw redirect(303, '/setup');

    const job = startBeatportJob({
      storage: ctx.storage,
      tidal,
      playlistId,
      beatport,
      urls: parsed.urls,
    });
    throw redirect(303, `/beatport?job=${job.id}`);
  },
};
