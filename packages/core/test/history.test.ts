import { describe, expect, it } from 'vitest';
import type { Storage } from '../src/storage/types.js';
import { HISTORY_UPDATED_AT_KEY, importHistory } from '../src/history/import.js';
import { fetchLastfmHistory } from '../src/history/lastfm.js';
import { fetchListenbrainzHistory } from '../src/history/listenbrainz.js';

const jsonFetch = (body: unknown): typeof fetch =>
  (async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch;

const statusFetch = (status: number): typeof fetch =>
  (async () => new Response('error', { status })) as unknown as typeof fetch;

describe('fetchLastfmHistory', () => {
  const page = {
    recenttracks: {
      track: [
        {
          name: 'Strobe',
          artist: { '#text': 'deadmau5' },
          album: { '#text': 'For Lack of a Better Name' },
          date: { uts: '1700000000' },
        },
        { name: 'Now Playing', artist: { '#text': 'X' }, '@attr': { nowplaying: 'true' } },
      ],
      '@attr': { totalPages: '1' },
    },
  };

  it('formats tracks and excludes the now-playing entry', async () => {
    const result = await fetchLastfmHistory({
      username: 'u',
      apiKey: 'k',
      fetchImpl: jsonFetch(page),
      sleepImpl: async () => {},
    });

    expect(result.complete).toBe(true);
    expect(result.tracks).toEqual([
      {
        name: 'Strobe',
        artist: 'deadmau5',
        album: 'For Lack of a Better Name',
        date: new Date(1_700_000_000_000).toISOString(),
      },
    ]);
  });

  it('sends the incremental cursor', async () => {
    let requested = '';
    const fetchImpl = (async (url: string) => {
      requested = url;
      return new Response(JSON.stringify(page), { status: 200 });
    }) as unknown as typeof fetch;

    await fetchLastfmHistory({ username: 'u', apiKey: 'k', fromEpoch: 123, fetchImpl });

    expect(requested).toContain('from=123');
    expect(requested).toContain('limit=200');
  });

  it('reports an incomplete fetch on HTTP errors', async () => {
    const result = await fetchLastfmHistory({
      username: 'u',
      apiKey: 'k',
      fetchImpl: statusFetch(500),
      sleepImpl: async () => {},
    });

    expect(result.complete).toBe(false);
    expect(result.tracks).toEqual([]);
  });
});

describe('fetchListenbrainzHistory', () => {
  it('formats listens', async () => {
    const result = await fetchListenbrainzHistory({
      username: 'u',
      token: 't',
      fetchImpl: jsonFetch({
        payload: {
          count: 1,
          listens: [
            {
              listened_at: 1_700_000_000,
              track_metadata: {
                track_name: 'Grey',
                artist_name: 'Kölsch',
                release_name: '1989',
              },
            },
          ],
        },
      }),
      sleepImpl: async () => {},
    });

    expect(result.complete).toBe(true);
    expect(result.tracks[0]).toEqual({
      name: 'Grey',
      artist: 'Kölsch',
      album: '1989',
      date: new Date(1_700_000_000_000).toISOString(),
    });
  });

  it('sends the token as an Authorization header', async () => {
    let auth = '';
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).Authorization ?? '';
      return new Response(JSON.stringify({ payload: { listens: [], count: 0 } }), { status: 200 });
    }) as unknown as typeof fetch;

    await fetchListenbrainzHistory({ username: 'u', token: 'secret', fetchImpl });

    expect(auth).toBe('Token secret');
  });

  it('gives up after five attempts and leaves the cursor untouched', async () => {
    const sleeps: number[] = [];
    const result = await fetchListenbrainzHistory({
      username: 'u',
      fetchImpl: statusFetch(500),
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(result.complete).toBe(false);
    expect(sleeps).toEqual([5000, 5000, 5000, 5000]);
  });
});

describe('importHistory', () => {
  const stubStorage = (cursor: number | null, inserted = 0) => {
    const setCalls: number[] = [];
    const configCalls: Array<[string, string]> = [];
    const storage = {
      importCursor: async () => cursor,
      upsertTracks: async () => inserted,
      setImportCursor: async (_source: string, epoch: number) => {
        setCalls.push(epoch);
      },
      setConfig: async (key: string, value: string) => {
        configCalls.push([key, value]);
      },
    } as unknown as Storage;
    return { storage, setCalls, configCalls };
  };

  const oneListenFetch = () =>
    jsonFetch({
      payload: {
        count: 1,
        listens: [
          {
            listened_at: 1_700_000_000,
            track_metadata: { track_name: 'Grey', artist_name: 'Kölsch' },
          },
        ],
      },
    });

  it('does not advance the cursor when the page is empty', async () => {
    const { storage, setCalls } = stubStorage(1_700_000_000);

    const result = await importHistory({
      storage,
      config: { source: 'listenbrainz', username: 'u' },
      fetchImpl: jsonFetch({ payload: { listens: [], count: 0 } }),
    });

    expect(result.complete).toBe(true);
    expect(result.cursor).toBe(1_700_000_000);
    expect(setCalls).toEqual([]);
  });

  it('advances the cursor to the newest fetched listen', async () => {
    const { storage, setCalls } = stubStorage(1_600_000_000);

    const result = await importHistory({
      storage,
      config: { source: 'listenbrainz', username: 'u' },
      fetchImpl: jsonFetch({
        payload: {
          count: 1,
          listens: [
            {
              listened_at: 1_700_000_000,
              track_metadata: { track_name: 'Grey', artist_name: 'Kölsch' },
            },
          ],
        },
      }),
    });

    expect(result.complete).toBe(true);
    expect(result.cursor).toBe(1_700_000_000);
    expect(setCalls).toEqual([1_700_000_000]);
  });

  it('records when new tracks were added to the history', async () => {
    const { storage, configCalls } = stubStorage(1_600_000_000, 2);

    const result = await importHistory({
      storage,
      config: { source: 'listenbrainz', username: 'u' },
      fetchImpl: oneListenFetch(),
    });

    expect(result.inserted).toBe(2);
    expect(configCalls).toHaveLength(1);
    expect(configCalls[0]![0]).toBe(HISTORY_UPDATED_AT_KEY);
    expect(configCalls[0]![1]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('does not touch the update timestamp when nothing was inserted', async () => {
    const { storage, configCalls } = stubStorage(1_600_000_000, 0);

    await importHistory({
      storage,
      config: { source: 'listenbrainz', username: 'u' },
      fetchImpl: oneListenFetch(),
    });

    expect(configCalls).toEqual([]);
  });
});
