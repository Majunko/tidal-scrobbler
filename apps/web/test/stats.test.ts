import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteStorage, type Storage, type TidalPort } from '@tidal/core';
import { createStatsService } from '../src/lib/server/stats';

const details = [
  { id: 't1', title: 'Strobe', version: '', fullTitle: 'Strobe', artists: ['deadmau5'] },
  { id: 't2', title: 'New', version: '', fullTitle: 'New', artists: ['X'] },
];

const stub = (onItems: () => void, fail = false): TidalPort => ({
  getUserPlaylists: async () => [],
  getPlaylistItems: async () => {
    onItems();
    if (fail) throw new Error('boom');
    return [
      { id: 't1', itemId: 'i1' },
      { id: 't2', itemId: 'i2' },
    ];
  },
  getPlaylistTrackIds: async () => new Set(),
  getTracks: async () => details,
  searchTracks: async () => [],
  getTrackDetails: async () => null,
  removeFromPlaylist: async () => ({ removed: 0 }),
  addToPlaylist: async () => ({ added: 0, batches: 0 }),
  getRequestCount: () => 0,
});

let storage: Storage;
let clock: number;
let calls: number;
let service: ReturnType<typeof createStatsService>;

const deps = (tidal: TidalPort) => ({
  storage,
  tidal,
  playlistId: 'playlist-1',
  history: [{ name: 'Strobe', artist: 'deadmau5' }],
});

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
  await storage.insertImportItems('batch', [
    { line: 'a', status: 'review' },
    { line: 'b', status: 'review' },
  ]);
  clock = 0;
  calls = 0;
  service = createStatsService({ ttlMs: 1000, minRefreshMs: 500, now: () => clock });
});

afterEach(async () => {
  await storage.close();
});

describe('stats service', () => {
  it('computes playlist size and what the cleanup would remove', async () => {
    const stats = await service.get(deps(stub(() => (calls += 1))));

    expect(stats).toMatchObject({
      playlist: 2,
      toRemove: 1,
      review: 2,
      throttled: false,
    });
    expect(stats.updatedAt).toEqual(expect.any(String));
    expect(calls).toBe(1);
  });

  it('serves reloads from the cache without touching Tidal', async () => {
    const tidal = stub(() => (calls += 1));
    await service.get(deps(tidal));
    clock = 100;
    await service.get(deps(tidal));
    clock = 900;
    await service.get(deps(tidal));

    expect(calls).toBe(1);
  });

  it('refreshes once the TTL expires', async () => {
    const tidal = stub(() => (calls += 1));
    await service.get(deps(tidal));
    clock = 1100;
    await service.get(deps(tidal));

    expect(calls).toBe(2);
  });

  it('shares one in-flight refresh between concurrent loads', async () => {
    const tidal = stub(() => (calls += 1));
    const [a, b] = await Promise.all([service.get(deps(tidal)), service.get(deps(tidal))]);

    expect(a).toEqual(b);
    expect(calls).toBe(1);
  });

  it('invalidating forces the next load to refresh', async () => {
    const tidal = stub(() => (calls += 1));
    await service.get(deps(tidal));
    service.invalidate();
    clock = 100;
    await service.get(deps(tidal));

    expect(calls).toBe(2);
  });

  it('throttles retries after a failed refresh', async () => {
    const tidal = stub(() => (calls += 1), true);
    const first = await service.get(deps(tidal));
    expect(first.playlist).toBeNull();
    expect(calls).toBe(1);

    clock = 100; // < minRefreshMs
    const second = await service.get(deps(tidal));
    expect(second.throttled).toBe(true);
    expect(calls).toBe(1);
  });

  it('keeps the review count fresh even when the playlist is cached', async () => {
    const tidal = stub(() => (calls += 1));
    const first = await service.get(deps(tidal));
    expect(first.review).toBe(2);

    await storage.insertImportItems('batch-2', [{ line: 'c', status: 'review' }]);
    clock = 100;
    const second = await service.get(deps(tidal));

    expect(second.review).toBe(3);
    expect(calls).toBe(1);
  });
});
