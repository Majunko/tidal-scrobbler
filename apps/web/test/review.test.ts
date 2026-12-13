import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteStorage, type Storage, type TidalPort } from '@tidal/core';
import {
  dismissImportItem,
  dismissListenedReviewItems,
  resolveImportItem,
} from '../src/lib/server/review';

let storage: Storage;
let added: string[];

const tidal = (existing: string[] = []): TidalPort => ({
  getUserPlaylists: async () => [],
  getPlaylistItems: async () => [],
  getPlaylistTrackIds: async () => new Set(existing),
  getTracks: async () => [],
  searchTracks: async () => [],
  getTrackDetails: async () => null,
  removeFromPlaylist: async () => ({ removed: 0 }),
  addToPlaylist: async (_playlistId, ids) => {
    added.push(...ids);
    return { added: ids.length, batches: 1 };
  },
  getRequestCount: () => 0,
});

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
  added = [];
});

afterEach(async () => {
  await storage.close();
});

const seedItem = async (): Promise<number> => {
  await storage.insertImportItems('batch-1', [
    { line: 'Grey - Kölsch', status: 'review', candidates: '[]' },
  ]);
  const [item] = await storage.getImportItems('review');
  return item!.id;
};

describe('resolveImportItem', () => {
  it('adds the chosen track and marks the item imported', async () => {
    const id = await seedItem();

    await resolveImportItem({ storage, tidal: tidal(), playlistId: 'playlist-1' }, id, 'tidal-42');

    expect(added).toEqual(['tidal-42']);
    const [item] = await storage.getImportItems('imported');
    expect(item).toMatchObject({ id, status: 'imported', tidalId: 'tidal-42' });
    expect(await storage.countImportItems('review')).toBe(0);
  });

  it('skips the add when the track is already on the playlist', async () => {
    const id = await seedItem();

    await resolveImportItem(
      { storage, tidal: tidal(['tidal-42']), playlistId: 'playlist-1' },
      id,
      'tidal-42',
    );

    expect(added).toEqual([]);
    const [item] = await storage.getImportItems('imported');
    expect(item).toMatchObject({ id, status: 'imported', tidalId: 'tidal-42' });
    expect(await storage.countImportItems('review')).toBe(0);
  });
});

describe('dismissImportItem', () => {
  it('marks the item dismissed without touching the playlist', async () => {
    const id = await seedItem();

    await dismissImportItem(storage, id);

    expect(added).toEqual([]);
    expect(await storage.countImportItems('dismissed')).toBe(1);
    expect(await storage.countImportItems('review')).toBe(0);
  });
});

describe('dismissListenedReviewItems', () => {
  const candidate = (fullTitle: string, artists: string[]) =>
    JSON.stringify([{ id: 'x', fullTitle, artists, titleOk: true, artistOk: true }]);

  it('dismisses items matched through the line or through a candidate', async () => {
    await storage.insertImportItems('batch-2', [
      { line: 'Grey - Kölsch', status: 'review', candidates: '[]' },
      {
        line: 'Source only - Someone',
        status: 'review',
        candidates: candidate('Sinner (Mathame Remix)', ['Monolink']),
      },
      { line: 'Nope - Nobody', status: 'review', candidates: '[]' },
    ]);

    const dismissed = await dismissListenedReviewItems(storage, [
      { name: 'Grey', artist: 'Kölsch' },
      { name: 'Sinner (Mathame Remix)', artist: 'Monolink' },
    ]);

    expect(dismissed).toBe(2);
    expect(await storage.countImportItems('dismissed')).toBe(2);
    expect(await storage.countImportItems('review')).toBe(1);
  });

  it('keeps the queue untouched without history', async () => {
    await seedItem();

    expect(await dismissListenedReviewItems(storage, [])).toBe(0);
    expect(await storage.countImportItems('review')).toBe(1);
  });

  it('ignores malformed candidate JSON instead of throwing', async () => {
    await storage.insertImportItems('batch-3', [
      { line: 'Grey - Kölsch', status: 'review', candidates: 'not json' },
    ]);

    expect(await dismissListenedReviewItems(storage, [{ name: 'Grey', artist: 'Kölsch' }])).toBe(1);
  });
});
