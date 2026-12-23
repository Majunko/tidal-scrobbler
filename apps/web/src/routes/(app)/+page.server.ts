import { createDemoTidalClient, planCleanup } from '@tidal/core';
import { redirect } from '@sveltejs/kit';
import { loadWebConfig } from '../../lib/server/config';
import { getDemoContext, resetDemoContext } from '../../lib/server/database';
import { getActiveJobSnapshot, getJobSnapshot, startCleanup } from '../../lib/server/jobs';
import { countReviewQueue } from '../../lib/server/review';
import {
  createSettingsContext,
  createTidalClientFor,
  loadHistoryConfig,
} from '../../lib/server/settings';
import { dashboardStats } from '../../lib/server/stats';
import type { RemoteStats } from '../../lib/stats-types';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const config = loadWebConfig();
  const requestedJob = url.searchParams.get('job');
  const job = requestedJob ? getJobSnapshot(requestedJob) : getActiveJobSnapshot();

  if (config.demoMode) {
    const { storage, dataset } = await getDemoContext();
    const plan = planCleanup(
      dataset.playlist.map((track) => ({ ...track, itemId: null })),
      dataset.tracks.map((track) => ({ name: track.name, artist: track.artist ?? '' })),
    );

    const remote: Promise<RemoteStats> = Promise.resolve({
      playlist: dataset.playlist.length,
      toRemove: plan.toRemove.length,
      review: await countReviewQueue(storage),
      updatedAt: null,
      throttled: false,
    });

    return {
      mode: 'demo' as const,
      configured: true,
      playlistName: dataset.config.playlist_name ?? null,
      history: dataset.tracks.length,
      latest: dataset.tracks.at(-1) ?? null,
      remote,
      job,
    };
  }

  const ctx = await createSettingsContext();
  const tracks = await ctx.storage.getTracks();
  const latest = await ctx.storage.getLatestTrack();
  const playlistName = await ctx.storage.getConfig('playlist_name');
  const playlistId = await ctx.storage.getConfig('playlist_id');
  const tidal = await createTidalClientFor(ctx);

  const remote: Promise<RemoteStats> =
    playlistId && tidal
      ? dashboardStats.get({ storage: ctx.storage, tidal, playlistId, history: tracks })
      : Promise.resolve({
          playlist: null,
          toRemove: null,
          review: await countReviewQueue(ctx.storage),
          updatedAt: null,
          throttled: false,
        });

  return {
    mode: 'live' as const,
    configured: Boolean(playlistId && tidal),
    playlistName,
    history: tracks.length,
    latest,
    remote,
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
