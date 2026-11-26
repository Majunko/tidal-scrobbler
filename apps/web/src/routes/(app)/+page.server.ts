import { buildDemoDataset, compareSongsAlreadyListened } from '@tidal/core';
import { loadWebConfig } from '../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../lib/server/database';

export const load = async () => {
  const config = loadWebConfig();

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
  };
};
