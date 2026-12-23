import type { Storage } from '../storage/types.js';
import { sleep } from '../utils/sleep.js';
import { fetchLastfmHistory } from './lastfm.js';
import { fetchListenbrainzHistory } from './listenbrainz.js';
import type { FetchHistoryResult } from './types.js';

export type HistorySource = 'lastfm' | 'listenbrainz';

export interface HistorySourceConfig {
  source: HistorySource;
  username: string;
  apiKey?: string | null;
  token?: string | null;
}

export interface ImportHistoryOptions {
  storage: Storage;
  config: HistorySourceConfig;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onLog?: (message: string) => void;
  onProgress?: (message: string) => void;
  onPage?: (page: number, total: number) => void;
}

export interface ImportHistoryResult {
  source: HistorySource;
  fetched: number;
  inserted: number;
  complete: boolean;
  cursor: number | null;
}

/** Config key holding the ISO timestamp of the last import that added tracks. */
export const HISTORY_UPDATED_AT_KEY = 'history_updated_at';

/**
 * Fetch new listens since the stored cursor and upsert them.
 *
 * The cursor only advances when the fetch completed, so a partial run is
 * retried from the same point instead of silently skipping history.
 */
export const importHistory = async ({
  storage,
  config,
  fetchImpl,
  sleepImpl = sleep,
  onLog = () => {},
  onProgress,
  onPage,
}: ImportHistoryOptions): Promise<ImportHistoryResult> => {
  const { source } = config;
  const storedCursor = await storage.importCursor(source);
  const fromEpoch = storedCursor ?? 0;

  const result: FetchHistoryResult =
    source === 'listenbrainz'
      ? await fetchListenbrainzHistory({
          username: config.username,
          token: config.token ?? null,
          fromEpoch,
          fetchImpl,
          sleepImpl,
          onProgress,
          onPage,
        })
      : await fetchLastfmHistory({
          username: config.username,
          apiKey: config.apiKey ?? '',
          fromEpoch,
          fetchImpl,
          sleepImpl,
          onProgress,
          onPage,
        });

  onLog(`Fetched ${result.tracks.length} track(s) from ${source}.`);

  // Save oldest -> newest so `getLatestTrack()` reflects the real last listen.
  const inserted = await storage.upsertTracks([...result.tracks].reverse());
  onLog(`Inserted ${inserted} new track(s).`);
  if (inserted > 0) {
    await storage.setConfig(HISTORY_UPDATED_AT_KEY, new Date().toISOString());
  }

  let cursor: number | null = storedCursor;
  if (result.complete) {
    // An empty page does not move the cursor: a scrobbler can submit a listen
    // with an older timestamp after we have seen it, and jumping to `now` would
    // skip that listen forever. Re-reading from the last known point is cheap.
    if (result.tracks.length > 0) {
      cursor = Math.max(
        ...result.tracks.map((track) => Math.floor(new Date(track.date).getTime() / 1000)),
      );
      await storage.setImportCursor(source, cursor);
    }
  } else {
    onLog('Fetch did not complete; import cursor left unchanged.');
  }

  return { source, fetched: result.tracks.length, inserted, complete: result.complete, cursor };
};
