import { sleep } from '../utils/sleep.js';
import type { FetchHistoryResult, HistoryFetchOptions, HistoryTrack } from './types.js';

const USER_AGENT = 'LastFMScrobbler/1.0 (https://github.com/Majunko/tidal_scrobbler_cli)';

interface LastfmTrack {
  name?: string;
  artist?: { '#text'?: string };
  album?: { '#text'?: string };
  date?: { uts?: string };
  '@attr'?: { nowplaying?: string };
}

interface LastfmResponse {
  recenttracks?: {
    track?: LastfmTrack | LastfmTrack[];
    '@attr'?: { totalPages?: string };
  };
}

export interface LastfmOptions extends HistoryFetchOptions {
  username: string;
  apiKey: string;
  fromEpoch?: number;
}

/**
 * Fetch the full (or incremental) Last.fm scrobble history, oldest page first.
 * A failed page stops the walk with `complete: false` so the cursor is not
 * advanced and the next run retries.
 */
export const fetchLastfmHistory = async ({
  username,
  apiKey,
  fromEpoch = 0,
  fetchImpl = fetch,
  sleepImpl = sleep,
  onProgress,
  onPage,
}: LastfmOptions): Promise<FetchHistoryResult> => {
  const allTracks: HistoryTrack[] = [];
  let page = 1;
  let complete = false;

  for (;;) {
    const url =
      `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks` +
      `&user=${encodeURIComponent(username)}&api_key=${encodeURIComponent(apiKey)}` +
      `&format=json&limit=200&page=${page}` +
      (fromEpoch > 0 ? `&from=${fromEpoch}` : '');

    try {
      const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = (await response.json()) as LastfmResponse;

      if (!data.recenttracks?.track) {
        onProgress?.('Unexpected Last.fm response.');
        break;
      }

      const raw = data.recenttracks.track;
      const tracks = Array.isArray(raw) ? raw : [raw];

      const formatted = tracks
        .filter((track) => track['@attr']?.nowplaying !== 'true')
        .map((track) => ({
          name: track.name ?? '',
          artist: track.artist?.['#text'] ?? '',
          album: track.album?.['#text'] ?? '',
          date: track.date?.uts
            ? new Date(Number.parseInt(track.date.uts, 10) * 1000).toISOString()
            : new Date().toISOString(),
        }));

      allTracks.push(...formatted);

      const totalPages = Number.parseInt(data.recenttracks['@attr']?.totalPages ?? '1', 10) || 1;
      onPage?.(page, totalPages);

      if (tracks.length < 200 || page >= totalPages) {
        complete = true;
        break;
      }

      page += 1;
      await sleepImpl(250); // Last.fm allows 5 requests/second
    } catch (error) {
      onProgress?.(`Error fetching Last.fm page ${page}: ${(error as Error).message}`);
      break;
    }
  }

  return { tracks: allTracks, complete };
};
