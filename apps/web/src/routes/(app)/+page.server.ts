import { compareSongsAlreadyListened, createDemoTidalClient } from '@tidal/core';
import { redirect } from '@sveltejs/kit';
import { loadWebConfig } from '../../lib/server/config';
import { getDemoContext, getLiveStorage, resetDemoContext } from '../../lib/server/database';
import { getActiveJobSnapshot, getJobSnapshot, startCleanup } from '../../lib/server/jobs';
import {
  createSettingsContext,
  createTidalClientFor,
  loadHistoryConfig,
} from '../../lib/server/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const config = loadWebConfig();
  const requestedJob = url.searchParams.get('job');
  const job = requestedJob ? getJobSnapshot(requestedJob) : getActiveJobSnapshot();

  if (config.demoMode) {
    const { dataset } = await getDemoContext();
    const listened = compareSongsAlreadyListened(dataset.playlist, dataset.tracks);
    return {
      mode: 'demo' as const,
      configured: true,
      playlistName: dataset.config.playlist_name ?? null,
      stats: {
        history: dataset.tracks.length,
        playlist: dataset.playlist.length,
        listened: listened.length,
        review: dataset.review.length,
      },
      latest: dataset.tracks.at(-1) ?? null,
      job,
    };
  }

  const storage = await getLiveStorage();
  const tracks = await storage.getTracks();
  const latest = await storage.getLatestTrack();
  const playlistName = await storage.getConfig('playlist_name');

  return {
    mode: 'live' as const,
    configured: Boolean(await storage.getConfig('playlist_id')),
    playlistName,
    stats: {
      history: tracks.length,
      playlist: null,
      listened: null,
      review: null,
    },
    latest,
    job,
  };
};

export const actions: Actions = {
  cleanup: async () => {
    const config = loadWebConfig();

    if (config.demoMode) {
      await resetDemoContext();
      const { storage, dataset } = await getDemoContext();
      const tidal = createDemoTidalClient({ dataset, latencyMs: 400 });
      const job = startCleanup({
        storage,
        tidal,
        playlistId: 'demo-playlist',
        history: null,
      });
      throw redirect(303, `/?job=${job.id}`);
    }

    const ctx = await createSettingsContext();
    const playlistId = await ctx.storage.getConfig('playlist_id');
    const tidal = await createTidalClientFor(ctx);
    if (!playlistId || !tidal) throw redirect(303, '/setup');

    const job = startCleanup({
      storage: ctx.storage,
      tidal,
      playlistId,
      history: await loadHistoryConfig(ctx),
    });
    throw redirect(303, `/?job=${job.id}`);
  },
};
