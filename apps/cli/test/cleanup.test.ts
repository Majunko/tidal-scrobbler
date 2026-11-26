import { describe, expect, it } from 'vitest';
import {
  buildDemoDataset,
  createDemoTidalClient,
  createFakeTidalClient,
  createSqliteStorage,
  seedStorage,
} from '@tidal/core';
import { planCleanup, runCleanup, sortArtistString } from '../src/jobs/cleanup.js';
import type { PlaylistSong } from '../src/jobs/cleanup.js';

const song = (id: string, itemId: string, name: string, artist: string): PlaylistSong => ({
  id,
  itemId,
  name,
  artist,
});

describe('sortArtistString', () => {
  it('sorts comma-separated artists', () => {
    expect(sortArtistString('Tiga, Kölsch')).toBe('Kölsch, Tiga');
  });
});

describe('planCleanup', () => {
  it('removes every occurrence of a listened track', () => {
    const playlist = [
      song('t1', 'a', 'Strobe', 'deadmau5'),
      song('t1', 'b', 'Strobe', 'deadmau5'),
      song('t2', 'c', 'Grey', 'Kölsch'),
    ];
    const plan = planCleanup(playlist, [{ name: 'Strobe', artist: 'deadmau5' }]);

    expect(plan.toRemove.map((entry) => entry.itemId)).toEqual(['a', 'b']);
    expect(plan.survivors.map((entry) => entry.itemId)).toEqual(['c']);
  });

  it('removes a duplicate occurrence even when the track is not listened', () => {
    const playlist = [
      song('t1', 'a', 'Unheard', 'X'),
      song('t1', 'b', 'Unheard', 'X'),
    ];
    const plan = planCleanup(playlist, []);

    expect(plan.listened).toEqual([]);
    expect(plan.duplicates).toHaveLength(1);
    expect(plan.toRemove.map((entry) => entry.itemId)).toEqual(['b']);
    expect(plan.survivors.map((entry) => entry.itemId)).toEqual(['a']);
  });

  it('does not remove the same item twice when it is both listened and duplicate', () => {
    const playlist = [
      song('t1', 'a', 'Strobe', 'deadmau5'),
      song('t1', 'b', 'Strobe', 'deadmau5'),
    ];
    const plan = planCleanup(playlist, [{ name: 'Strobe', artist: 'deadmau5' }]);

    expect(plan.toRemove).toHaveLength(2);
    expect(new Set(plan.toRemove).size).toBe(2);
  });
});

describe('runCleanup', () => {
  it('cleans the demo playlist end to end', async () => {
    const dataset = buildDemoDataset();
    const storage = createSqliteStorage({ path: ':memory:' });
    await seedStorage(storage, dataset);
    const tidal = createDemoTidalClient({ dataset, latencyMs: 0 });

    const result = await runCleanup({ tidal, storage, playlistId: 'demo-playlist' });

    expect(result.playlistSize).toBe(120);
    expect(result.historySize).toBe(300);
    expect(result.listened).toBe(90);
    expect(result.removed).toBe(90);
    expect(result.survivors).toHaveLength(30);
    expect(await tidal.getPlaylistItems('demo-playlist')).toHaveLength(30);

    await storage.close();
  });

  it('does nothing when the playlist is empty', async () => {
    const storage = createSqliteStorage({ path: ':memory:' });
    await storage.connect();
    await storage.ensureSchema();
    const tidal = createFakeTidalClient({ playlist: [] });

    const result = await runCleanup({ tidal, storage, playlistId: 'p' });

    expect(result.playlistSize).toBe(0);
    expect(result.removed).toBe(0);
    await storage.close();
  });
});
