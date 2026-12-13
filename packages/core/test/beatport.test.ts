import { describe, expect, it } from 'vitest';
import type { BeatportToken, BeatportTokenStore } from '../src/beatport/index.js';
import {
  createBeatportClient,
  dedupeBeatportTracks,
  filterBeatportTracks,
  genreIdFromUrl,
  normalizeApiTracks,
  obtainToken,
  parseBeatportUrls,
} from '../src/beatport/index.js';

describe('genreIdFromUrl', () => {
  it('reads the id from a genre top-100 URL', () => {
    expect(
      genreIdFromUrl('https://www.beatport.com/genre/techno-raw-deep-hypnotic/92/top-100'),
    ).toBe(92);
    expect(genreIdFromUrl('https://www.beatport.com/genre/techno/6/top-100/')).toBe(6);
  });

  it('rejects anything that is not a genre top-100 URL', () => {
    expect(genreIdFromUrl('https://www.beatport.com/')).toBeNull();
    expect(genreIdFromUrl('https://www.beatport.com/release/x/123')).toBeNull();
    expect(genreIdFromUrl('not a url')).toBeNull();
  });
});

describe('parseBeatportUrls', () => {
  it('keeps one entry per genre and ignores comments and blanks', () => {
    const parsed = parseBeatportUrls(`
      # my lists
      https://www.beatport.com/genre/techno/6/top-100

      https://www.beatport.com/genre/techno/6/top-100/
      https://www.beatport.com/genre/house/5/top-100
    `);

    expect(parsed.urls).toEqual([
      'https://www.beatport.com/genre/techno/6/top-100',
      'https://www.beatport.com/genre/house/5/top-100',
    ]);
    expect(parsed.rejected).toEqual([]);
  });

  it('reports lines that are not top-100 URLs', () => {
    const parsed = parseBeatportUrls(
      'https://example.com/genre/x/1\nhttps://www.beatport.com/genre/x/1/top-100',
    );

    expect(parsed.urls).toHaveLength(1);
    expect(parsed.rejected).toEqual(['https://example.com/genre/x/1']);
  });
});

describe('normalizeApiTracks', () => {
  it('folds the mix into the title, keeps remixers and drops the duplicate artists', () => {
    const tracks = normalizeApiTracks({
      results: [
        {
          name: 'Strobe',
          mix_name: 'Original Mix',
          artists: [{ name: 'deadmau5' }],
          remixers: [],
        },
        {
          name: 'Sinner',
          mix_name: 'Mathame Remix',
          artists: [{ name: 'Monolink' }],
          remixers: [{ name: 'Mathame' }, { name: 'Monolink' }],
        },
        { name: '', artists: [{ name: 'Nobody' }] },
        { name: 'No artist', artists: [] },
      ],
    });

    expect(tracks).toEqual([
      { name: 'Strobe', artist: ['deadmau5'] },
      { name: 'Sinner Mathame Remix', artist: ['Monolink', 'Mathame'] },
    ]);
  });

  it('accepts a bare array too', () => {
    expect(normalizeApiTracks([{ name: 'Grey', artists: [{ name: 'Kölsch' }] }])).toEqual([
      { name: 'Grey', artist: ['Kölsch'] },
    ]);
  });
});

describe('dedupeBeatportTracks', () => {
  it('merges the lists and counts repeats across them', () => {
    const { tracks, duplicates } = dedupeBeatportTracks([
      [
        { name: 'A', artist: ['X'] },
        { name: 'B', artist: ['Y'] },
      ],
      [
        { name: 'B', artist: ['Y'] },
        { name: 'C', artist: ['Z'] },
      ],
    ]);

    expect(tracks.map((track) => track.name)).toEqual(['A', 'B', 'C']);
    expect(duplicates).toBe(1);
  });
});

describe('filterBeatportTracks', () => {
  const tracks = [
    { name: 'Strobe', artist: ['deadmau5'] },
    { name: 'Grey', artist: ['Kölsch'] },
    { name: 'New Track', artist: ['New Artist'] },
    { name: 'Both', artist: ['Shared'] },
  ];

  it('splits into on playlist, listened and pending, in that order', () => {
    const result = filterBeatportTracks({
      tracks,
      history: [
        { name: 'Strobe', artist: 'deadmau5' },
        { name: 'Both', artist: 'Shared' },
      ],
      playlist: [
        { name: 'Grey', artist: 'Kölsch' },
        { name: 'Both', artist: 'Shared' },
      ],
    });

    expect(result.onPlaylist.map((track) => track.name)).toEqual(['Grey', 'Both']);
    expect(result.listened.map((track) => track.name)).toEqual(['Strobe']);
    expect(result.pending.map((track) => track.name)).toEqual(['New Track']);
  });

  it('returns everything as pending without history or playlist', () => {
    const result = filterBeatportTracks({ tracks, history: [], playlist: [] });
    expect(result.onPlaylist).toEqual([]);
    expect(result.listened).toEqual([]);
    expect(result.pending).toHaveLength(tracks.length);
  });
});

describe('obtainToken', () => {
  it('reuses a cached token that is still valid', async () => {
    let calls = 0;
    const store: BeatportTokenStore = {
      get: () => ({
        accessToken: 'cached',
        refreshToken: 'refresh',
        expiresAt: 2_000_000,
      }),
      save: () => {},
    };

    const token = await obtainToken({
      username: 'user',
      password: 'pass',
      clientId: 'client',
      tokenStore: store,
      now: () => 1_000_000,
      fetchImpl: (async () => {
        calls += 1;
        throw new Error('should not call the network');
      }) as typeof fetch,
    });

    expect(token.accessToken).toBe('cached');
    expect(calls).toBe(0);
  });

  it('refreshes an expired token and persists the new one', async () => {
    let saved: BeatportToken | null = null;
    const store: BeatportTokenStore = {
      get: () => ({ accessToken: 'old', refreshToken: 'refresh-me', expiresAt: 0 }),
      save: (token) => {
        saved = token;
      },
    };

    const token = await obtainToken({
      username: 'user',
      password: 'pass',
      clientId: 'client',
      tokenStore: store,
      now: () => 1_000_000,
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        expect(url).toContain('/auth/o/token/');
        expect(String(init?.body)).toContain('grant_type=refresh_token');
        return new Response(
          JSON.stringify({ access_token: 'fresh', refresh_token: 'next', expires_in: 3600 }),
          { status: 200 },
        );
      }) as typeof fetch,
    });

    expect(token).toMatchObject({ accessToken: 'fresh', refreshToken: 'next' });
    expect(token.expiresAt).toBe(1_000_000 + 3_600_000);
    expect(saved).toMatchObject({ accessToken: 'fresh' });
  });
});

describe('createBeatportClient', () => {
  const validToken = (): BeatportToken => ({
    accessToken: 'token',
    refreshToken: 'refresh',
    expiresAt: Number.MAX_SAFE_INTEGER,
  });

  it('fetches and normalizes the top tracks', async () => {
    let requested = '';
    const client = createBeatportClient({
      username: 'user',
      password: 'pass',
      clientId: 'client',
      tokenStore: { get: validToken, save: () => {} },
      fetchImpl: (async (input: string | URL | Request) => {
        requested = String(input);
        return new Response(
          JSON.stringify({
            results: [{ name: 'Grey', mix_name: 'Original Mix', artists: [{ name: 'Kölsch' }] }],
            count: 1,
            next: null,
          }),
          { status: 200 },
        );
      }) as typeof fetch,
    });

    const tracks = await client.fetchTopTracks(92, 100);

    expect(requested).toContain('/catalog/genres/92/top/100/');
    expect(requested).toContain('per_page=100');
    expect(tracks).toEqual([{ name: 'Grey', artist: ['Kölsch'] }]);
    expect(client.getRequestCount()).toBe(1);
  });

  it('clears the token and retries once on a 401', async () => {
    let cleared = false;
    let apiCalls = 0;
    let current: BeatportToken | null = validToken();
    const store: BeatportTokenStore = {
      get: () => current,
      save: (token) => {
        current = token;
      },
      clear: () => {
        cleared = true;
        current = null;
      },
    };

    const client = createBeatportClient({
      username: 'user',
      password: 'pass',
      clientId: 'client',
      tokenStore: store,
      now: () => 1_000_000,
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/catalog/')) {
          apiCalls += 1;
          if (apiCalls === 1) return new Response('nope', { status: 401 });
          return new Response(JSON.stringify({ results: [], count: 0, next: null }), {
            status: 200,
          });
        }
        if (url.includes('/auth/login/')) {
          return new Response('{}', {
            status: 200,
            headers: { 'set-cookie': 'session=abc; Path=/' },
          });
        }
        if (url.includes('/auth/o/authorize/')) {
          return new Response('', {
            status: 302,
            headers: { location: 'https://api.beatport.com/v4/auth/o/post-message/?code=abc' },
          });
        }
        if (url.includes('/auth/o/token/')) {
          expect(String(init?.body)).toContain('grant_type=authorization_code');
          return new Response(JSON.stringify({ access_token: 'fresh', expires_in: 3600 }), {
            status: 200,
          });
        }
        throw new Error(`unexpected request: ${url}`);
      }) as typeof fetch,
    });

    await client.fetchTopTracks(6, 100);

    expect(cleared).toBe(true);
    expect(apiCalls).toBe(2);
  });
});
