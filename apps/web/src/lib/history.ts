import { foldForSearch } from './search';

/** One row of the listening history, as exposed by GET /api/tracks. */
export interface HistoryTrack {
  name: string;
  artist: string;
  album: string;
  date: string;
}

export interface HistoryPayload {
  version: string;
  /** When the history was last changed: import time, or newest track as fallback. */
  updatedAt: string | null;
  tracks: HistoryTrack[];
}

export type HistorySortKey = 'name' | 'artist' | 'album' | 'date';
export type SortDirection = 'asc' | 'desc';

export interface IndexedHistoryTrack {
  track: HistoryTrack;
  search: string;
}

/** Lowercased, accent-free searchable text for title, artist and album. */
export const buildHistoryIndex = (tracks: HistoryTrack[]): IndexedHistoryTrack[] =>
  tracks.map((track) => ({
    track,
    search: foldForSearch(`${track.name} ${track.artist} ${track.album}`),
  }));

/**
 * Filter the downloaded history in the browser. Every whitespace-separated
 * term must appear in the title, artist or album.
 */
export const filterHistoryIndex = (
  entries: IndexedHistoryTrack[],
  query: string,
): HistoryTrack[] => {
  const terms = foldForSearch(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return entries.map((entry) => entry.track);
  return entries
    .filter((entry) => terms.every((term) => entry.search.includes(term)))
    .map((entry) => entry.track);
};

/** Stable sort: equal values keep the input order (newest first). */
export const sortHistoryTracks = (
  tracks: HistoryTrack[],
  key: HistorySortKey,
  direction: SortDirection,
): HistoryTrack[] => {
  const factor = direction === 'asc' ? 1 : -1;
  return [...tracks].sort((a, b) => {
    const compared =
      key === 'date'
        ? a.date.localeCompare(b.date)
        : a[key].localeCompare(b[key], undefined, { sensitivity: 'base' });
    return compared * factor;
  });
};

/**
 * Rows are only inserted and never updated, so the count and the newest date
 * identify the dataset. Used as the payload version and for the API ETag.
 */
export const historyVersion = (tracks: HistoryTrack[]): string =>
  `${tracks.length}:${tracks[0]?.date ?? ''}`;

let cached: HistoryPayload | null = null;
let pending: Promise<HistoryPayload> | null = null;
let lastRefreshedAt: string | null = null;

const REFRESHED_AT_KEY = 'tidal-scrobbler:history-refreshed-at';

const readStoredRefreshedAt = (): string | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(REFRESHED_AT_KEY);
  } catch {
    return null;
  }
};

const storeRefreshedAt = (value: string): void => {
  lastRefreshedAt = value;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(REFRESHED_AT_KEY, value);
  } catch {
    // Storage disabled (private mode): keep the in-memory value for this session.
  }
};

/** ISO time of the last successful refresh of the browser's local copy. */
export const readHistoryRefreshedAt = (): string | null =>
  lastRefreshedAt ?? readStoredRefreshedAt();

/** Drop the in-browser cache. */
export const clearHistoryCache = (): void => {
  cached = null;
  pending = null;
  lastRefreshedAt = null;
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(REFRESHED_AT_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
};

/**
 * Download the whole history once and keep it in memory for the session, so
 * searching and navigating back to /history does not hit the server again.
 * The API revalidates with ETag, so `force` is cheap when nothing changed.
 */
export const loadHistory = async (force = false): Promise<HistoryPayload> => {
  if (pending) return pending;
  if (cached && !force) return cached;

  const request = (async () => {
    const response = await fetch('/api/tracks');
    if (!response.ok) {
      throw new Error(`Could not load the track history (HTTP ${response.status}).`);
    }
    const payload = (await response.json()) as HistoryPayload;
    cached = payload;
    storeRefreshedAt(new Date().toISOString());
    return payload;
  })();

  pending = request;
  try {
    return await request;
  } finally {
    if (pending === request) pending = null;
  }
};
