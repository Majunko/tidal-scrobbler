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
      tracks: [
        { name: 'Strobe', artist: 'deadmau5', status: 'listened', duplicate: false },
        { name: 'Grey', artist: 'Kölsch', status: 'onPlaylist', duplicate: false },
        { name: 'New Track', artist: 'New Artist', status: 'added', duplicate: false },
      ],
      tracksTruncated: false,
    });

    const items = await tidal.getPlaylistItems('demo-playlist');
    expect(items).toHaveLength(2);
  });

  it('marks tracks repeated across lists as duplicates', async () => {
    const tidal = createFakeTidalClient({
      playlist: [],
      catalogue: [
        { id: 'c1', name: 'Track One', artist: 'Artist One' },
        { id: 'c2', name: 'Track Two', artist: 'Artist Two' },
      ],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([
        { name: 'Track One', artist: ['Artist One'] },
        { name: 'Track Two', artist: ['Artist Two'] },
      ]),
      urls: [
        'https://www.beatport.com/genre/techno/6/top-100',
        'https://www.beatport.com/genre/house/5/top-100',
      ],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.duplicates).toBe(2);
    expect(result.imported).toBe(2);
    expect(result.added).toBe(2);
    expect(result.tracks).toEqual([
      { name: 'Track One', artist: 'Artist One', status: 'added', duplicate: true },
      { name: 'Track Two', artist: 'Artist Two', status: 'added', duplicate: true },
    ]);
    expect(result.tracksTruncated).toBe(false);
  });

  it('records review and not-found tracks in the details', async () => {
    const tidal = createFakeTidalClient({
      playlist: [],
      catalogue: [{ id: 'c1', name: 'Ambiguous', artist: 'Other Artist' }],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([
        { name: 'Ambiguous', artist: ['Unknown Artist'] },
        { name: 'Nowhere', artist: ['Nobody'] },
      ]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.review).toBe(1);
    expect(result.notfound).toBe(1);
    expect(result.tracks).toEqual([
      { name: 'Ambiguous', artist: 'Unknown Artist', status: 'review', duplicate: false },
      { name: 'Nowhere', artist: 'Nobody', status: 'notfound', duplicate: false },
    ]);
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
    expect(result.tracks).toEqual([
      { name: 'Strobe', artist: 'deadmau5', status: 'listened', duplicate: false },
      { name: 'Grey', artist: 'Kölsch', status: 'onPlaylist', duplicate: false },
    ]);
    expect(result.tracksTruncated).toBe(false);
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

  it('skips a track that is already in the review queue', async () => {
    await storage.insertImportItems('batch-review', [
      { line: 'Ambiguous - Unknown Artist', status: 'review', candidates: '[]' },
    ]);
    const tidal = createFakeTidalClient({
      playlist: [],
      catalogue: [{ id: 'c1', name: 'Ambiguous', artist: 'Unknown Artist' }],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([{ name: 'Ambiguous', artist: ['Unknown Artist'] }]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.alreadyInReview).toBe(1);
    expect(result.pending).toBe(0);
    expect(result.imported).toBe(0);
    expect(result.review).toBe(0);
    expect(result.tracks).toEqual([
      { name: 'Ambiguous', artist: 'Unknown Artist', status: 'alreadyInReview', duplicate: false },
    ]);
    expect(await storage.countImportItems('review')).toBe(1);
    expect(await tidal.getPlaylistItems('demo-playlist')).toHaveLength(0);
  });

  it('does not add a not-found track again on a later run', async () => {
    const tidal = createFakeTidalClient({ playlist: [], catalogue: [] });
    const run = () =>
      waitFor(
        startBeatportJob({
          storage,
          tidal,
          playlistId: 'demo-playlist',
          beatport: beatportWith([{ name: 'Nowhere', artist: ['Nobody'] }]),
          urls: ['https://www.beatport.com/genre/techno/6/top-100'],
        }).id,
      );

    const first = await run();
    expect((first.result as BeatportJobResult).notfound).toBe(1);
    expect(await storage.countImportItems('notfound')).toBe(1);

    const second = await run();
    const result = second.result as BeatportJobResult;

    expect(result.alreadyInReview).toBe(1);
    expect(result.pending).toBe(0);
    expect(result.notfound).toBe(0);
    expect(result.tracks).toEqual([
      { name: 'Nowhere', artist: 'Nobody', status: 'alreadyInReview', duplicate: false },
    ]);
    expect(await storage.countImportItems('notfound')).toBe(1);
  });

  it('re-queues a dismissed track that was never listened', async () => {
    await storage.insertImportItems('batch-dismissed', [
      { line: 'Ambiguous - Unknown Artist', status: 'dismissed', candidates: '[]' },
    ]);
    const tidal = createFakeTidalClient({
      playlist: [],
      catalogue: [{ id: 'c1', name: 'Ambiguous', artist: 'Other Artist' }],
    });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([{ name: 'Ambiguous', artist: ['Unknown Artist'] }]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.alreadyInReview).toBe(0);
    expect(result.review).toBe(1);
    expect(await storage.countImportItems('review')).toBe(1);
  });

  it('skips a dismissed track once it appears in the listening history', async () => {
    await storage.insertImportItems('batch-dismissed-listened', [
      { line: 'Strobe - deadmau5', status: 'dismissed', candidates: '[]' },
    ]);
    const tidal = createFakeTidalClient({ playlist: [], catalogue: [] });

    const job = startBeatportJob({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      beatport: beatportWith([{ name: 'Strobe', artist: ['deadmau5'] }]),
      urls: ['https://www.beatport.com/genre/techno/6/top-100'],
    });

    const final = await waitFor(job.id);
    const result = final.result as BeatportJobResult;

    expect(result.listened).toBe(1);
    expect(result.alreadyInReview).toBe(0);
    expect(result.pending).toBe(0);
    expect(result.tracks[0]?.status).toBe('listened');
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
