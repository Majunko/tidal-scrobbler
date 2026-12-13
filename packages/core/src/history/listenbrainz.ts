import { sleep } from '../utils/sleep.js';
import type { FetchHistoryResult, HistoryFetchOptions, HistoryTrack } from './types.js';

const USER_AGENT = 'ListenBrainzScrobbler/1.0 (https://github.com/Majunko/tidal_scrobbler_cli)';

interface ListenbrainzListen {
  listened_at?: number;
  track_metadata?: {
    track_name?: string;
    artist_name?: string;
    release_name?: string;
  };
}

interface ListenbrainzResponse {
  payload?: { listens?: ListenbrainzListen[]; count?: number };
}

export interface ListenbrainzOptions extends HistoryFetchOptions {
  username: string;
  token?: string | null;
  fromEpoch?: number;
}

/**
 * Fetch ListenBrainz listens, walking backwards with `max_ts`.
 *
 * Retries each page up to 3 times. A page that never succeeds stops the walk
 * with `complete: false`, leaving the cursor untouched.
 */
export const fetchListenbrainzHistory = async ({
  username,
  token,
  fromEpoch = 0,
  fetchImpl = fetch,
  sleepImpl = sleep,
  onProgress,
  onPage,
}: ListenbrainzOptions): Promise<FetchHistoryResult> => {
  const allTracks: HistoryTrack[] = [];
  let complete = false;
  let maxTs: number | null = null;
  const minTs = fromEpoch > 0 ? fromEpoch : null;

  const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
  if (token) headers.Authorization = `Token ${token}`;

  for (;;) {
    const params = new URLSearchParams();
    params.set('count', '1000');
    if (maxTs !== null) params.set('max_ts', String(maxTs));
    else if (minTs !== null) params.set('min_ts', String(minTs));

    const url = `https://api.listenbrainz.org/1/user/${encodeURIComponent(username)}/listens?${params.toString()}`;

    let data: ListenbrainzResponse | null = null;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        const response = await fetchImpl(url, { headers });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('text/html')) {
          // api.listenbrainz.org answers with a browser-challenge page from
          // datacenter IPs often enough to be worth naming.
          throw new Error('HTML response (browser challenge?)');
        }
        data = (await response.json()) as ListenbrainzResponse;
        break;
      } catch (error) {
        onProgress?.(
          `ListenBrainz page failed (attempt ${attempt}/5): ${(error as Error).message}`,
        );
        if (attempt < 5) await sleepImpl(5000);
      }
    }

    if (!data) break;

    const listens = Array.isArray(data.payload?.listens) ? data.payload.listens : [];

    const formatted = listens
      .filter((listen) => listen.listened_at && listen.track_metadata)
      .map((listen) => ({
        name: listen.track_metadata?.track_name ?? '',
        artist: listen.track_metadata?.artist_name ?? '',
        album: listen.track_metadata?.release_name ?? '',
        date: new Date((listen.listened_at ?? 0) * 1000).toISOString(),
      }));

    allTracks.push(...formatted);
    onPage?.(allTracks.length, allTracks.length);

    const count = data.payload?.count ?? listens.length;
    if (count >= 1000 && listens.length > 0) {
      const last = listens[listens.length - 1];
      const nextMax = (last?.listened_at ?? 0) - 1;
      if (nextMax !== maxTs) {
        maxTs = nextMax;
        await sleepImpl(2000); // Conservative against ListenBrainz throttling
      } else {
        complete = true;
        break;
      }
    } else {
      complete = true;
      break;
    }
  }

  return { tracks: allTracks, complete };
};
