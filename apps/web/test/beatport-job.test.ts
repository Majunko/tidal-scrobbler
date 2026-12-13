import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createFakeTidalClient,
  createSqliteStorage,
  type BeatportClient,
  type Storage,
} from '@tidal/core';
import {
  getJobSnapshot,
  startBeatportJob,
  subscribeJob,
  type JobSnapshot,
} from '../src/lib/server/jobs';
import type { BeatportJobResult } from '../src/lib/job-types';

const waitFor = (id: string): Promise<JobSnapshot> =>
  new Promise((resolve) => {
    const done = (snapshot: JobSnapshot) => snapshot.status !== 'running';

    const current = getJobSnapshot(id);
    if (current && done(current)) {
      resolve(current);
      return;
    }

    const unsubscribe = subscribeJob(id, (snapshot) => {
      if (!done(snapshot)) return;
      unsubscribe();
      resolve(snapshot);
    });

    const latest = getJobSnapshot(id);
    if (latest && done(latest)) {
      unsubscribe();
      resolve(latest);
    }
  });

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
  await storage.upsertTracks([{ name: 'Strobe', artist: 'deadmau5' }]);
});

afterEach(async () => {
  await storage.close();
});

const beatportWith = (tracks: Array<{ name: string; artist: string[] }>): BeatportClient => ({
  fetchTopTracks: async () => tracks,
  getRequestCount: () => 0,
});

describe('beatport job', () => {
  it('skips listened tracks and playlist tracks, then imports the rest', async () => {
    const tidal = createFakeTidalClient({
      playlist: [{ id: 'p1', name: 'Grey', artist: 'Kölsch' }],
      catalogue: [{ id: 'n1', name: 'New Track', artist: 'New Artist' }],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([
        { name: 'Strobe', artist: ['deadmau5'] },
        { name: 'Grey', artist: ['Kölsch'] },
        { name: 'New Track', artist: ['New Artist'] },
      ]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    expect(final.status).toBe('done');
    expect(final.error).toBeNull();
    expect(final.result).toMatchObject({
      urls: 1,
      fetched: 3,
      duplicates: 0,
      listened: 1,
      onPlaylist: 1,
      pending: 1,
      imported: 1,
      review: 0,
      notfound: 0,
      added: 1,
      alreadyPresent: 0,
    });

    const items = await tidal.getPlaylistItems('demo-playlist');
    expect(items).toHaveLength(2);
  });

  it('collapses duplicates when the same genres are fetched twice', async () => {
    const tidal = createFakeTidalClient({ playlist: [], catalogue: [] });
    const list = [
      { name: 'A', artist: ['X'] },
      { name: 'B', artist: ['Y'] },
    ];

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith(list),
      urls: [
        'https://www.beatport.com/genre/techno/6/top-100',
        'https://www.beatport.com/genre/house/5/top-100',
      ],
    });

    const final = await waitFor(job.id);
    expect(final.result).toMatchObject({
      urls: 2,
      fetched: 2,
      duplicates: 2,
    });
  });

  it('reports nothing to import when every track is already known', async () => {
    const tidal = createFakeTidalClient({
      playlist: [{ id: 'p1', name: 'Grey', artist: 'Kölsch' }],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([
        { name: 'Strobe', artist: ['deadmau5'] },
        { name: 'Grey', artist: ['Kölsch'] },
      ]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.pending).toBe(0);
    expect(result.imported).toBe(0);
    expect(result.added).toBe(0);
    expect(await storage.countImportItems('review')).toBe(0);
  });

  it('keeps the lists that did load when another genre fails', async () => {
    const tidal = createFakeTidalClient({ playlist: [], catalogue: [] });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: {
        fetchTopTracks: async (genreId) => {
          if (genreId === 5) throw new Error('HTTP 503');
          return [{ name: 'A', artist: ['X'] }];
        },
        getRequestCount: () => 0,
      },
      urls: [
        'https://www.beatport.com/genre/house/5/top-100',
        'https://www.beatport.com/genre/techno/6/top-100',
      ],
    });

    const final = await waitFor(job.id);
    expect(final.result).toMatchObject({ urls: 2, failed: 1, fetched: 1 });
  });

  it('fails clearly without a valid genre URL', async () => {
    const tidal = createFakeTidalClient();

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([]),
      urls: ['https://example.com/nope'],
    });

    const final = await waitFor(job.id);
    expect(final.status).toBe('error');
    expect(final.error).toContain('No valid Beatport top-100 URL');
  });
});
