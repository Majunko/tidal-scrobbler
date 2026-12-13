import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  TidalApiError,
  buildDemoDataset,
  createDemoTidalClient,
  createSqliteStorage,
  seedStorage,
  type Storage,
} from '@tidal/core';
import {
  getActiveJobSnapshot,
  getJobSnapshot,
  startCleanup,
  subscribeJob,
  type JobSnapshot,
} from '../src/lib/server/jobs';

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

    // The job may have finished between the first read and subscribing.
    const latest = getJobSnapshot(id);
    if (latest && done(latest)) {
      unsubscribe();
      resolve(latest);
    }
  });

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await seedStorage(storage, buildDemoDataset());
});

afterEach(async () => {
  await storage.close();
});

describe('cleanup job', () => {
  it('runs the demo playlist end to end', async () => {
    const tidal = createDemoTidalClient({ latencyMs: 0 });
    const job = startCleanup({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      history: null,
    });

    expect(job.status).toBe('running');
    expect(getActiveJobSnapshot()?.id).toBe(job.id);

    const final = await waitFor(job.id);

    expect(final.status).toBe('done');
    expect(final.error).toBeNull();
    expect(final.result).toMatchObject({
      fetched: 0,
      inserted: 0,
      listened: 90,
      removed: 90,
      survivors: 30,
    });

    const result = final.result as import('../src/lib/job-types').CleanupJobResult;
    expect(result.tracksTruncated).toBe(false);
    expect(result.tracks.length).toBe(88);
    expect(result.tracks.every((track) => track.listened)).toBe(true);
    expect(result.tracks.filter((track) => track.duplicate)).toHaveLength(2);
    expect(result.tracks.reduce((sum, track) => sum + track.removedCount, 0)).toBe(90);
    expect(getActiveJobSnapshot()).toBeNull();
  });

  it('walks through the phases in order', async () => {
    const tidal = createDemoTidalClient({ latencyMs: 0 });
    const phases: string[] = [];
    const job = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });
    subscribeJob(job.id, (snapshot) => phases.push(snapshot.phase));

    await waitFor(job.id);

    expect(phases).toContain('playlist');
    expect(phases).toContain('matching');
    expect(phases).toContain('removing');
    expect(phases[phases.length - 1]).toBe('done');
  });

  it('returns the running job instead of starting a second one', async () => {
    const tidal = createDemoTidalClient({ latencyMs: 5 });
    const first = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });
    const second = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });

    expect(second.id).toBe(first.id);
    await waitFor(first.id);
  });

  it('imports new listens before cleaning and reports them', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          payload: {
            count: 1,
            listens: [
              {
                listened_at: 1_797_123_492,
                track_metadata: { track_name: 'Fresh Listen', artist_name: 'Tester' },
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as unknown as typeof fetch;

    try {
      const tidal = createDemoTidalClient({ latencyMs: 0 });
      const job = startCleanup({
        storage,
        tidal,
        playlistId: 'demo-playlist',
        history: { source: 'listenbrainz', username: 'u' },
      });
      const final = await waitFor(job.id);

      expect(final.result).toMatchObject({
        fetched: 1,
        inserted: 1,
        historyComplete: true,
      });
      expect(await storage.trackExists('Tester', 'Fresh Listen')).toBe(true);
      expect((await storage.getTracks()).length).toBe(301);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('drops review items whose track is already listened', async () => {
    await storage.upsertTracks([{ name: 'Review test track', artist: 'Nobody' }]);
    await storage.insertImportItems('batch-review', [
      { line: 'Review test track - Nobody', status: 'review', candidates: '[]' },
    ]);

    const tidal = createDemoTidalClient({ latencyMs: 0 });
    const job = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });
    const final = await waitFor(job.id);
    const result = final.result as import('../src/lib/job-types').CleanupJobResult;

    expect(result.reviewDismissed).toBeGreaterThanOrEqual(1);
    const review = await storage.getImportItems('review');
    expect(review.some((item) => item.line === 'Review test track - Nobody')).toBe(false);
  });

  it('records an error when Tidal fails', async () => {
    const tidal = createDemoTidalClient({ latencyMs: 0 });
    tidal.getPlaylistItems = async () => {
      throw new Error('HTTP 500 boom');
    };

    const job = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });
    const final = await waitFor(job.id);

    expect(final.status).toBe('error');
    expect(final.error).toContain('boom');
    expect(final.message).toBe('Job failed');
    expect(getActiveJobSnapshot()).toBeNull();
  });

  it('tells the user to reconnect when Tidal has no refresh token', async () => {
    const tidal = createDemoTidalClient({ latencyMs: 0 });
    tidal.getPlaylistItems = async () => {
      throw new TidalApiError('no refresh token available', 401);
    };

    const job = startCleanup({ storage, tidal, playlistId: 'demo-playlist', history: null });
    const final = await waitFor(job.id);

    expect(final.status).toBe('error');
    expect(final.error).toMatch(/Reconnect/i);
  });

  it('reports a 404-able unknown job as null', () => {
    expect(getJobSnapshot('nope')).toBeNull();
  });
});
