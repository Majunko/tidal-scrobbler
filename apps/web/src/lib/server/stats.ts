import {
  joinArtists,
  planCleanup,
  sortArtistString,
  type Storage,
  type TidalPort,
} from '@tidal/core';
import type { RemoteStats } from '../stats-types';
import { countReviewQueue } from './review';

export interface StatsDeps {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
  history: { name: string; artist: string }[];
}

export interface StatsOptions {
  ttlMs?: number;
  minRefreshMs?: number;
  now?: () => number;
}

const EMPTY = { playlist: null, toRemove: null, updatedAt: null } as const;

/**
 * Playlist stats hit Tidal (playlist items + track metadata), so they are
 * cached and rate limited:
 *
 * - within `ttlMs` every page load is served from the cache, so reloading does
 *   not generate a single request;
 * - after the TTL, at most one attempt is made per `minRefreshMs`, so a reload
 *   storm cannot queue hundreds of calls;
 * - concurrent loads share one in-flight refresh;
 * - `invalidate()` (called when a job finishes) clears the cache and allows the
 *   next load to refresh immediately.
 */
export const createStatsService = ({
  ttlMs = 60_000,
  minRefreshMs = 30_000,
  now = Date.now,
}: StatsOptions = {}) => {
  let cache: {
    at: number;
    value: { playlist: number; toRemove: number; updatedAt: string };
  } | null = null;
  let inFlight: Promise<RemoteStats> | null = null;
  // -Infinity (not 0) so the very first load is never throttled, even when the
  // clock is small.
  let lastAttempt = Number.NEGATIVE_INFINITY;

  const get = async ({ storage, tidal, playlistId, history }: StatsDeps): Promise<RemoteStats> => {
    const review = await countReviewQueue(storage);
    const at = now();

    if (cache && at - cache.at < ttlMs) {
      return { ...cache.value, review, throttled: false };
    }

    if (inFlight) return inFlight;

    if (at - lastAttempt < minRefreshMs) {
      return { ...(cache?.value ?? EMPTY), review, throttled: true };
    }

    lastAttempt = at;

    inFlight = (async () => {
      try {
        const items = await tidal.getPlaylistItems(playlistId);
        const details = await tidal.getTracks([...new Set(items.map((item) => item.id))]);
        const byId = new Map(details.map((track) => [track.id, track]));

        const playlist = items.map((item) => {
          const detail = byId.get(item.id);
          return {
            id: item.id,
            itemId: item.itemId,
            name: detail?.fullTitle ?? '',
            artist: detail ? joinArtists(detail.artists) : '',
          };
        });

        const library = history.map((track) => ({
          name: track.name,
          artist: sortArtistString(track.artist),
        }));
        const plan = planCleanup(playlist, library);

        const value = {
          playlist: items.length,
          toRemove: plan.toRemove.length,
          updatedAt: new Date().toISOString(),
        };
        cache = { at: now(), value };
        return { ...value, review, throttled: false };
      } catch (error) {
        console.error(`Dashboard stats failed: ${(error as Error).message}`);
        return { ...(cache?.value ?? EMPTY), review, throttled: false };
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  };

  const invalidate = (): void => {
    cache = null;
    lastAttempt = Number.NEGATIVE_INFINITY;
  };

  return { get, invalidate };
};

/** Process-wide cache used by the dashboard. */
export const dashboardStats = createStatsService();
