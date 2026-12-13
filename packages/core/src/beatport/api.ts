import { stripInvisible } from '../matching/normalize.js';
import {
  BEATPORT_API_BASE_URL,
  BEATPORT_USER_AGENT,
  beatportError,
  clearToken,
  obtainToken,
} from './auth.js';
import type { BeatportClientOptions, BeatportTokenStore, BeatportTrack } from './types.js';

interface RawBeatportItem {
  name?: string;
  mix_name?: string;
  artists?: Array<{ name?: string }>;
  remixers?: Array<{ name?: string }>;
}

const MAX_PAGES = 10;

const normalizeText = (value: unknown): string =>
  stripInvisible(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Beatport adds the mix to the title and lists remixers next to the artists, so
 * "Original Mix" is dropped and remixers are folded into the artist list; the
 * Tidal search then sees the same "Name (Mix) - A, B" line the CLI produced.
 */
export const normalizeApiTracks = (payload: unknown): BeatportTrack[] => {
  const list = Array.isArray(payload)
    ? payload
    : ((payload as { results?: unknown[]; data?: unknown[] })?.results ??
      (payload as { data?: unknown[] })?.data ??
      []);

  const tracks: BeatportTrack[] = [];
  for (const raw of list as RawBeatportItem[]) {
    const name = normalizeText(raw?.name);
    if (!name) continue;

    let mix = normalizeText(raw?.mix_name);
    if (/Original Mix$/i.test(mix)) mix = '';
    const fullTitle = [name, mix].filter(Boolean).join(' ');

    const names = [
      ...(raw?.artists ?? []).map((artist) => normalizeText(artist?.name)),
      ...(raw?.remixers ?? []).map((artist) => normalizeText(artist?.name)),
    ].filter(Boolean);

    const seen = new Set<string>();
    const artist = names.filter((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (artist.length) tracks.push({ name: fullTitle, artist });
  }
  return tracks;
};

const requestAll = async (
  url: string,
  params: Record<string, string>,
  token: string,
  fetchImpl: typeof fetch,
  limit?: number,
): Promise<unknown[]> => {
  const results: unknown[] = [];
  let page = 1;

  for (;;) {
    const query = new URLSearchParams({
      ...params,
      page: String(page),
      per_page: '100',
    });
    const response = await fetchImpl(`${url}?${query.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': BEATPORT_USER_AGENT,
      },
    });

    if (response.status === 401) throw beatportError('Token rejected', 401);
    if (response.status >= 400) {
      throw beatportError(
        `Beatport API returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`,
        response.status,
      );
    }

    const data = (await response.json()) as {
      results?: unknown[];
      count?: number;
      next?: unknown;
    };
    const items = Array.isArray(data) ? (data as unknown[]) : (data.results ?? []);
    results.push(...items);

    const total = data?.count ?? results.length;
    if ((limit && results.length >= limit) || results.length >= total || !data?.next) break;

    page += 1;
    if (page > MAX_PAGES) break;
  }

  return results;
};

export interface BeatportClient {
  /** Top `count` (max 100) tracks of a genre, refreshed once on a 401. */
  fetchTopTracks: (genreId: number, count?: number) => Promise<BeatportTrack[]>;
  getRequestCount: () => number;
}

/**
 * Small client around the public Beatport API. Token handling lives in
 * `auth.ts`; this only adds the retry-once-on-401 behaviour the CLI had.
 */
export const createBeatportClient = (options: BeatportClientOptions): BeatportClient => {
  const fetchImpl = options.fetchImpl ?? fetch;
  const tokenStore: BeatportTokenStore = options.tokenStore ?? {
    get: () => null,
    save: () => {},
  };
  const auth = { ...options, fetchImpl, tokenStore };
  let requests = 0;

  const requestTopTracks = async (genreId: number, count: number): Promise<BeatportTrack[]> => {
    const capped = Math.min(count, 100);
    const token = await obtainToken(auth);
    requests += 1;
    const results = await requestAll(
      `${BEATPORT_API_BASE_URL}/catalog/genres/${genreId}/top/${capped}/`,
      {},
      token.accessToken,
      fetchImpl,
      capped,
    );
    return normalizeApiTracks(results.slice(0, capped));
  };

  return {
    fetchTopTracks: async (genreId, count = 100) => {
      try {
        return await requestTopTracks(genreId, count);
      } catch (error) {
        if ((error as { status?: number }).status !== 401) throw error;
        await clearToken(auth);
        return await requestTopTracks(genreId, count);
      }
    },
    getRequestCount: () => requests,
  };
};
