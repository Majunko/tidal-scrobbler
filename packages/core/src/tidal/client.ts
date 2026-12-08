import { chunkArray } from '../utils/chunk.js';
import { TidalApiError } from './errors.js';
import { TokenBucket } from './limiter.js';
import { refreshAccessToken } from './oauth.js';
import type {
  AddResult,
  PlaylistItem,
  PlaylistSummary,
  RateLimiter,
  RemoveResult,
  TidalPort,
  TidalTokens,
  TokenStore,
  TrackDetails,
} from './types.js';

const DEFAULT_BASE_URL = 'https://openapi.tidal.com/v2';
const DEFAULT_TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';
const ID_BATCH_SIZE = 20;
const MAX_PAGES = 50;

interface JsonApiResource {
  id?: string | number;
  type?: string;
  attributes?: {
    title?: string;
    version?: string;
    name?: string;
    accessType?: string;
    playlistType?: string;
    lastModifiedAt?: string;
    numberOfItems?: number;
  };
  relationships?: { artists?: { data?: Array<{ id?: string | number }> } };
  meta?: { itemId?: string | number | null };
}

interface JsonApiDocument {
  data?: JsonApiResource | JsonApiResource[];
  included?: JsonApiResource[];
  links?: { next?: string | null };
}

export interface TidalClientOptions {
  clientId: string;
  clientSecret: string;
  tokenStore: TokenStore;
  limiter?: RateLimiter;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  baseUrl?: string;
  tokenUrl?: string;
  countryCode?: string;
  locale?: string;
  maxRefreshAttempts?: number;
  maxRateLimitRetries?: number;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
}

interface RetryState {
  auth: number;
  rate: number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const asArray = (value: JsonApiResource | JsonApiResource[] | undefined): JsonApiResource[] => {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
};

const buildArtistMap = (included: JsonApiResource[] | undefined): Map<string, string> => {
  const map = new Map<string, string>();
  for (const resource of included ?? []) {
    if (resource.type === 'artists' && resource.id !== undefined) {
      map.set(String(resource.id), resource.attributes?.name ?? '');
    }
  }
  return map;
};

const toTrackDetails = (
  resource: JsonApiResource,
  artists: Map<string, string>,
): TrackDetails | null => {
  if (resource.id === undefined) return null;
  const attributes = resource.attributes ?? {};
  const title = attributes.title ?? '';
  const version = attributes.version ?? '';
  const artistIds = resource.relationships?.artists?.data ?? [];
  return {
    id: String(resource.id),
    title,
    version,
    fullTitle: version ? `${title} (${version})` : title,
    artists: artistIds
      .map((artist) => (artist.id === undefined ? undefined : artists.get(String(artist.id))))
      .filter((name): name is string => Boolean(name)),
  };
};

/**
 * Real Tidal client.
 *
 * Auth, rate limiting (token bucket, 429 with Retry-After) and the 20-id batch
 * limit live here so callers never have to think about them.
 */
export const createTidalClient = (options: TidalClientOptions): TidalPort => {
  const {
    clientId,
    clientSecret,
    tokenStore,
    limiter = new TokenBucket(),
    fetchImpl = fetch,
    sleepImpl = defaultSleep,
    baseUrl = DEFAULT_BASE_URL,
    tokenUrl = DEFAULT_TOKEN_URL,
    countryCode = 'US',
    locale = 'en-US',
    maxRefreshAttempts = 3,
    maxRateLimitRetries = 6,
  } = options;

  let tokens: TidalTokens | null = null;
  let refreshPromise: Promise<TidalTokens> | null = null;
  let requestCount = 0;

  const loadTokens = async (): Promise<TidalTokens | null> => {
    if (!tokens) tokens = await tokenStore.get();
    return tokens;
  };

  const saveTokens = async (next: TidalTokens): Promise<void> => {
    tokens = next;
    await tokenStore.save(next);
  };

  const refreshTokens = async (): Promise<TidalTokens> => {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const current = await loadTokens();
        if (!current?.refreshToken) {
          throw new TidalApiError('no refresh token available', 401);
        }
        const next = await refreshAccessToken({
          clientId,
          clientSecret,
          refreshToken: current.refreshToken,
          fetchImpl,
          tokenUrl,
        });
        await saveTokens(next);
        return next;
      })().finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  };

  const toApiError = async (response: Response): Promise<TidalApiError> => {
    let detail = '';
    try {
      const payload = (await response.json()) as { errors?: Array<{ detail?: string }> };
      detail = (payload.errors ?? [])
        .map((error) => error.detail)
        .filter(Boolean)
        .join('; ');
    } catch {
      // Body is not JSON: fall back to the status only.
    }
    return new TidalApiError(
      `HTTP ${response.status}${detail ? ` ${detail}` : ''}`,
      response.status,
    );
  };

  const performFetch = async (path: string, requestOptions: RequestOptions): Promise<Response> => {
    await limiter.acquire();
    requestCount += 1;

    const current = await loadTokens();
    const headers: Record<string, string> = {
      Accept: 'application/vnd.api+json',
      Authorization: `Bearer ${current?.accessToken ?? ''}`,
    };
    if (requestOptions.body !== undefined) {
      headers['Content-Type'] = 'application/vnd.api+json';
    }

    const url = path.startsWith('http') ? path : `${baseUrl}${path}`;
    return fetchImpl(url, {
      method: requestOptions.method ?? 'GET',
      headers,
      body: requestOptions.body === undefined ? undefined : JSON.stringify(requestOptions.body),
    });
  };

  const request = async (
    path: string,
    requestOptions: RequestOptions = {},
    state: RetryState = { auth: 0, rate: 0 },
  ): Promise<JsonApiDocument | null> => {
    const response = await performFetch(path, requestOptions);

    if (response.status === 401) {
      if (state.auth >= maxRefreshAttempts) {
        throw new TidalApiError('access token refresh failed too many times', 401);
      }
      await refreshTokens();
      return request(path, requestOptions, { ...state, auth: state.auth + 1 });
    }

    if (response.status === 429) {
      if (state.rate >= maxRateLimitRetries) {
        throw new TidalApiError('rate limited by Tidal for too long', 429);
      }
      limiter.drain();
      const retryAfter = Number(response.headers.get('Retry-After') ?? 2) || 2;
      await sleepImpl(retryAfter * 1000 * (state.rate + 1));
      return request(path, requestOptions, { ...state, rate: state.rate + 1 });
    }

    if (response.status === 200) {
      return (await response.json()) as JsonApiDocument;
    }
    if (response.status === 201) {
      return (await response.json().catch(() => null)) as JsonApiDocument | null;
    }
    if (response.status === 204) return null;

    throw await toApiError(response);
  };

  const getPlaylistItems = async (playlistId: string): Promise<PlaylistItem[]> => {
    const items: PlaylistItem[] = [];
    let nextPath: string | null =
      `/playlists/${playlistId}/relationships/items?countryCode=${countryCode}&locale=${locale}`;
    let page = 0;

    while (nextPath && page < MAX_PAGES) {
      const data = await request(nextPath);
      for (const item of data?.data ? asArray(data.data) : []) {
        if (item.id === undefined) continue;
        items.push({
          id: String(item.id),
          itemId:
            item.meta?.itemId === undefined || item.meta.itemId === null
              ? null
              : String(item.meta.itemId),
        });
      }
      nextPath = data?.links?.next ?? null;
      page += 1;
    }

    return items;
  };

  const getPlaylistTrackIds = async (playlistId: string): Promise<Set<string>> => {
    const items = await getPlaylistItems(playlistId);
    return new Set(items.map((item) => item.id));
  };

  const getUserPlaylists = async (): Promise<PlaylistSummary[]> => {
    const playlists: PlaylistSummary[] = [];
    // Ask Tidal for the order we show by default. If the response omits
    // lastModifiedAt, the list is still recent-first instead of random.
    let nextPath: string | null =
      `/playlists?filter[owners.id]=me&countryCode=${countryCode}&locale=${locale}&sort=-lastModifiedAt`;
    let page = 0;

    while (nextPath && page < MAX_PAGES) {
      const data = await request(nextPath);
      for (const entry of data?.data ? asArray(data.data) : []) {
        if (entry.id === undefined) continue;
        playlists.push({
          id: String(entry.id),
          title: entry.attributes?.name ?? '(untitled)',
          privacy: entry.attributes?.accessType ?? 'unknown',
          type: entry.attributes?.playlistType ?? '',
          lastModifiedAt: entry.attributes?.lastModifiedAt ?? null,
          numberOfItems:
            typeof entry.attributes?.numberOfItems === 'number'
              ? entry.attributes.numberOfItems
              : null,
        });
      }
      nextPath = data?.links?.next ?? null;
      page += 1;
    }

    return playlists;
  };

  const getTracks = async (trackIds: string[]): Promise<TrackDetails[]> => {
    const unique = [...new Set(trackIds.map(String))];
    if (!unique.length) return [];

    const tracks: TrackDetails[] = [];
    for (const batch of chunkArray(unique, ID_BATCH_SIZE)) {
      const data = await request(
        `/tracks?countryCode=${countryCode}&filter[id]=${batch.join(',')}&include=artists`,
      );
      const artists = buildArtistMap(data?.included);
      for (const resource of data?.data ? asArray(data.data) : []) {
        const details = toTrackDetails(resource, artists);
        if (details) tracks.push(details);
      }
    }

    return tracks;
  };

  const searchTracks = async (
    query: string,
    searchOptions: { limit?: number } = {},
  ): Promise<TrackDetails[]> => {
    const limit = searchOptions.limit ?? 25;
    const data = await request(
      `/searchResults?filter[query]=${encodeURIComponent(query)}` +
        `&countryCode=${countryCode}&locale=${locale}` +
        `&include=tracks.artists&page[limit]=${limit}`,
    );

    const artists = buildArtistMap(data?.included);
    const tracks: TrackDetails[] = [];
    for (const resource of data?.included ?? []) {
      if (resource.type !== 'tracks') continue;
      const details = toTrackDetails(resource, artists);
      if (details) tracks.push(details);
    }
    return tracks;
  };

  const getTrackDetails = async (trackId: string): Promise<TrackDetails | null> => {
    const data = await request(
      `/tracks/${trackId}?include=artists&countryCode=${countryCode}&locale=${locale}`,
    );
    const resource = data?.data ? asArray(data.data)[0] : undefined;
    if (!resource) return null;
    return toTrackDetails(resource, buildArtistMap(data?.included));
  };

  const removeFromPlaylist = async (
    playlistId: string,
    items: PlaylistItem[],
  ): Promise<RemoveResult> => {
    if (!items.length) return { removed: 0 };

    let removed = 0;
    for (const batch of chunkArray(items, ID_BATCH_SIZE)) {
      await request(`/playlists/${playlistId}/relationships/items`, {
        method: 'DELETE',
        body: {
          data: batch.map((item) => ({
            id: item.id,
            meta: { itemId: item.itemId },
            type: 'tracks',
          })),
        },
      });
      removed += batch.length;
    }

    return { removed };
  };

  const addToPlaylist = async (playlistId: string, trackIds: string[]): Promise<AddResult> => {
    const unique = [...new Set(trackIds.map(String))];
    if (!unique.length) return { added: 0, batches: 0 };

    const batches = chunkArray(unique, ID_BATCH_SIZE);
    let added = 0;
    for (const batch of batches) {
      await request(`/playlists/${playlistId}/relationships/items`, {
        method: 'POST',
        body: { data: batch.map((id) => ({ id, type: 'tracks' })) },
      });
      added += batch.length;
    }

    return { added, batches: batches.length };
  };

  return {
    getUserPlaylists,
    getPlaylistItems,
    getPlaylistTrackIds,
    getTracks,
    searchTracks,
    getTrackDetails,
    removeFromPlaylist,
    addToPlaylist,
    getRequestCount: () => requestCount,
  };
};
