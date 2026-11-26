import { describe, expect, it } from 'vitest';
import {
  buildDemoDataset,
  compareSongsAlreadyListened,
  createDemoTidalClient,
  createSqliteStorage,
  seedStorage,
} from '../src/index.js';

describe('demo loop (core integration)', () => {
  it('cleans the demo playlist end to end with the fake Tidal client', async () => {
    const dataset = buildDemoDataset();
    const storage = createSqliteStorage({ path: ':memory:' });
    await seedStorage(storage, dataset);

    const tidal = createDemoTidalClient({ dataset, latencyMs: 0 });

    const items = await tidal.getPlaylistItems('demo-playlist');
    expect(items).toHaveLength(120);

    const details = await tidal.getTracks([...new Set(items.map((item) => item.id))]);
    const byId = new Map(details.map((track) => [track.id, track]));

    const playlistTracks = items.map((item) => {
      const detail = byId.get(item.id);
      return {
        id: item.id,
        itemId: item.itemId,
        name: detail?.fullTitle ?? '',
        artist: detail?.artists.join(', ') ?? '',
      };
    });

    const listened = compareSongsAlreadyListened(playlistTracks, await storage.getTracks());
    expect(listened).toHaveLength(90);

    const removed = await tidal.removeFromPlaylist('demo-playlist', listened);
    expect(removed.removed).toBe(90);
    expect(await tidal.getPlaylistItems('demo-playlist')).toHaveLength(30);

    expect(tidal.getRequestCount()).toBeGreaterThan(0);
    await storage.close();
  });

  it('does not touch the playlist when the history is empty', async () => {
    const storage = createSqliteStorage({ path: ':memory:' });
    await storage.connect();
    await storage.ensureSchema();

    const tidal = createDemoTidalClient({ latencyMs: 0 });
    const items = await tidal.getPlaylistItems('demo-playlist');
    const listened = compareSongsAlreadyListened(items, await storage.getTracks());

    expect(listened).toEqual([]);
    expect(await tidal.getPlaylistItems('demo-playlist')).toHaveLength(120);
    await storage.close();
  });
});
