import { describe, expect, it, vi } from 'vitest';
import { TidalApiError, createTidalClient } from '../src/tidal/index.js';
import type { TidalPort, TidalTokens } from '../src/tidal/index.js';

interface RecordedCall {
  url: string;
  init: RequestInit;
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const createFetch = (handlers: Array<Response | (() => Response)>) => {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const handler = handlers.shift();
    if (!handler) throw new Error(`unexpected fetch call: ${String(url)}`);
    return typeof handler === 'function' ? handler() : handler;
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
};

const createStore = (initial: TidalTokens | null) => {
  let current = initial;
  const saves: TidalTokens[] = [];
  return {
    store: {
      get: () => current,
      save: (tokens: TidalTokens) => {
        current = tokens;
        saves.push(tokens);
      },
    },
    saves,
  };
};

const noopLimiter = { acquire: async () => {}, drain: () => {} };

const buildClient = (
  fetchImpl: typeof fetch,
  store: { get: () => TidalTokens | null; save: (t: TidalTokens) => void },
  overrides: Partial<Parameters<typeof createTidalClient>[0]> = {},
): TidalPort =>
  createTidalClient({
    clientId: 'cid',
    clientSecret: 'secret',
    tokenStore: store,
    limiter: noopLimiter,
    fetchImpl,
    sleepImpl: async () => {},
    ...overrides,
  });

const tokens: TidalTokens = { accessToken: 'old', refreshToken: 'r1', expiresAt: null };

describe('createTidalClient: search', () => {
  it('maps included artists into candidates', async () => {
    const { fetchImpl, calls } = createFetch([
      jsonResponse({
        data: [],
        included: [
          {
            type: 'tracks',
            id: '1',
            attributes: { title: 'Säurebad', version: 'Deat Marotta Remix' },
            relationships: { artists: { data: [{ id: '9' }] } },
          },
          { type: 'artists', id: '9', attributes: { name: 'Deat Marotta' } },
        ],
      }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const results = await client.searchTracks('säurebad');

    expect(results).toEqual([
      {
        id: '1',
        title: 'Säurebad',
        version: 'Deat Marotta Remix',
        fullTitle: 'Säurebad (Deat Marotta Remix)',
        artists: ['Deat Marotta'],
      },
    ]);
    expect(calls[0]?.url).toContain('filter[query]=s%C3%A4urebad');
    expect(calls[0]?.url).toContain('page[limit]=25');
    expect(calls[0]?.init.headers).toMatchObject({ Authorization: 'Bearer old' });
  });

  it('honours a custom limit', async () => {
    const { fetchImpl, calls } = createFetch([jsonResponse({ data: [], included: [] })]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.searchTracks('x', { limit: 50 });

    expect(calls[0]?.url).toContain('page[limit]=50');
  });
});

describe('createTidalClient: batching', () => {
  it('splits getTracks into batches of 20 ids', async () => {
    const { fetchImpl, calls } = createFetch([
      jsonResponse({ data: [] }),
      jsonResponse({ data: [] }),
      jsonResponse({ data: [] }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.getTracks(Array.from({ length: 45 }, (_, index) => `id-${index}`));

    expect(calls).toHaveLength(3);
    const sizes = calls.map((call) => {
      const match = call.url.match(/filter\[id\]=([^&]*)/);
      return match ? decodeURIComponent(match[1] ?? '').split(',').length : 0;
    });
    expect(sizes).toEqual([20, 20, 5]);
  });

  it('deduplicates ids before batching', async () => {
    const { fetchImpl, calls } = createFetch([jsonResponse({ data: [] })]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.getTracks(['a', 'a', 'b']);

    expect(calls).toHaveLength(1);
    expect(decodeURIComponent(calls[0]?.url ?? '')).toContain('filter[id]=a,b');
  });

  it('removes playlist items in batches of 20 with item ids', async () => {
    const { fetchImpl, calls } = createFetch([
      new Response(null, { status: 204 }),
      new Response(null, { status: 204 }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const items = Array.from({ length: 25 }, (_, index) => ({
      id: `t${index}`,
      itemId: `i${index}`,
    }));
    const result = await client.removeFromPlaylist('playlist-1', items);

    expect(result.removed).toBe(25);
    expect(calls).toHaveLength(2);
    const bodies = calls.map(
      (call) =>
        JSON.parse(String(call.init.body)) as {
          data: Array<{ id: string; type: string; meta: { itemId: string } }>;
        },
    );
    expect(bodies[0]?.data).toHaveLength(20);
    expect(bodies[1]?.data).toHaveLength(5);
    expect(bodies[0]?.data[0]).toEqual({ id: 't0', type: 'tracks', meta: { itemId: 'i0' } });
    expect(calls[0]?.init.method).toBe('DELETE');
  });

  it('adds tracks in batches of 20 and deduplicates', async () => {
    const { fetchImpl, calls } = createFetch([jsonResponse({}, 201), jsonResponse({}, 201)]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const ids = Array.from({ length: 25 }, (_, index) => `t${index}`);
    const result = await client.addToPlaylist('playlist-1', [...ids, ...ids]);

    expect(result).toEqual({ added: 25, batches: 2 });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.init.method).toBe('POST');
  });
});

describe('createTidalClient: playlists', () => {
  it('asks Tidal for the recently-modified order', async () => {
    const { fetchImpl, calls } = createFetch([jsonResponse({ data: [], links: { next: null } })]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.getUserPlaylists();

    expect(calls[0]?.url).toContain('sort=-lastModifiedAt');
  });

  it('maps the metadata used for sorting', async () => {
    const { fetchImpl } = createFetch([
      jsonResponse({
        data: [
          {
            id: 'p1',
            attributes: {
              name: 'Techno 2026',
              accessType: 'PRIVATE',
              playlistType: 'USER',
              lastModifiedAt: '2026-11-01T10:00:00.000Z',
              numberOfItems: 42,
            },
          },
          { id: 'p2', attributes: { name: 'No metadata' } },
        ],
        links: { next: null },
      }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const playlists = await client.getUserPlaylists();

    expect(playlists).toEqual([
      {
        id: 'p1',
        title: 'Techno 2026',
        privacy: 'PRIVATE',
        type: 'USER',
        lastModifiedAt: '2026-11-01T10:00:00.000Z',
        numberOfItems: 42,
      },
      {
        id: 'p2',
        title: 'No metadata',
        privacy: 'unknown',
        type: '',
        lastModifiedAt: null,
        numberOfItems: null,
      },
    ]);
  });
});

describe('createTidalClient: pagination', () => {
  it('follows links.next for playlist items', async () => {
    const { fetchImpl, calls } = createFetch([
      jsonResponse({
        data: [{ id: 't1', meta: { itemId: 'i1' } }],
        links: { next: 'https://openapi.tidal.com/v2/playlists/p/items?page=2' },
      }),
      jsonResponse({
        data: [{ id: 't2', meta: { itemId: 'i2' } }],
        links: { next: null },
      }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const items = await client.getPlaylistItems('p');

    expect(items).toEqual([
      { id: 't1', itemId: 'i1' },
      { id: 't2', itemId: 'i2' },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toContain('page=2');
  });
});

describe('createTidalClient: retries', () => {
  it('refreshes the token on 401 and retries once', async () => {
    const { fetchImpl, calls } = createFetch([
      new Response(null, { status: 401 }),
      jsonResponse({ access_token: 'new', refresh_token: 'r2', expires_in: 60 }),
      jsonResponse({ data: [], included: [] }),
    ]);
    const { store, saves } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.searchTracks('x');

    expect(saves).toHaveLength(1);
    expect(saves[0]?.accessToken).toBe('new');
    expect(calls).toHaveLength(3);
    expect(calls[1]?.url).toContain('/oauth2/token');
    expect(calls[2]?.init.headers).toMatchObject({ Authorization: 'Bearer new' });
  });

  it('keeps the stored refresh token when Tidal omits a new one', async () => {
    const { fetchImpl } = createFetch([
      new Response(null, { status: 401 }),
      jsonResponse({ access_token: 'new', expires_in: 60 }),
      jsonResponse({ data: [], included: [] }),
    ]);
    const { store, saves } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    await client.searchTracks('x');

    expect(saves[0]).toMatchObject({ accessToken: 'new', refreshToken: 'r1' });
  });

  it('gives up after too many 401s', async () => {
    const { fetchImpl } = createFetch([
      new Response(null, { status: 401 }),
      jsonResponse({ access_token: 'new', refresh_token: 'r2' }),
      new Response(null, { status: 401 }),
      jsonResponse({ access_token: 'new2', refresh_token: 'r3' }),
      new Response(null, { status: 401 }),
      jsonResponse({ access_token: 'new3', refresh_token: 'r4' }),
      new Response(null, { status: 401 }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store, { maxRefreshAttempts: 2 });

    await expect(client.searchTracks('x')).rejects.toThrow(/refresh failed too many times/);
  });

  it('backs off on 429 using Retry-After and drains the limiter', async () => {
    const sleepCalls: number[] = [];
    const limiter = { acquire: async () => {}, drain: vi.fn() };
    const { fetchImpl } = createFetch([
      new Response(null, { status: 429, headers: { 'Retry-After': '1' } }),
      jsonResponse({ data: [], included: [] }),
    ]);
    const { store } = createStore(tokens);

    const client = createTidalClient({
      clientId: 'cid',
      clientSecret: 'secret',
      tokenStore: store,
      limiter,
      fetchImpl,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    await client.searchTracks('x');

    expect(sleepCalls).toEqual([1000]);
    expect(limiter.drain).toHaveBeenCalledTimes(1);
  });

  it('fails clearly when there is no refresh token', async () => {
    const { fetchImpl } = createFetch([new Response(null, { status: 401 })]);
    const { store } = createStore(null);
    const client = buildClient(fetchImpl, store);

    await expect(client.searchTracks('x')).rejects.toThrow(/no refresh token available/);
  });
});

describe('createTidalClient: errors', () => {
  it('surfaces Tidal error details', async () => {
    const { fetchImpl } = createFetch([
      new Response(JSON.stringify({ errors: [{ detail: 'Invalid playlist id' }] }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }),
    ]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    const error = await client.getPlaylistItems('nope').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TidalApiError);
    expect((error as TidalApiError).status).toBe(404);
    expect((error as TidalApiError).message).toContain('Invalid playlist id');
  });

  it('tracks the request count', async () => {
    const { fetchImpl } = createFetch([jsonResponse({ data: [] }), jsonResponse({ data: [] })]);
    const { store } = createStore(tokens);
    const client = buildClient(fetchImpl, store);

    expect(client.getRequestCount()).toBe(0);
    await client.getPlaylistItems('p');
    await client.getPlaylistItems('p');
    expect(client.getRequestCount()).toBe(2);
  });
});
