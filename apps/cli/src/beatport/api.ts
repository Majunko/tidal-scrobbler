import axios from 'axios';
import { stripInvisible } from '@tidal/core';
import { API_BASE_URL, USER_AGENT, clearCachedToken, obtainToken } from './auth.js';

export interface BeatportTrack {
  name: string;
  artist: string[];
}

interface RawBeatportItem {
  name?: string;
  mix_name?: string;
  artists?: Array<{ name?: string }>;
  remixers?: Array<{ name?: string }>;
}

const normalizeText = (value: unknown): string =>
  stripInvisible(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();

const normalizeApiTracks = (payload: unknown): BeatportTrack[] => {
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

const requestAll = async (url: string, params: Record<string, string>, limit?: number) => {
  const token = await obtainToken();
  const results: unknown[] = [];
  let page = 1;

  for (;;) {
    const response = await axios.get(url, {
      params: { ...params, page, per_page: 100 },
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      validateStatus: () => true,
    });

    if (response.status === 401) throw Object.assign(new Error('Token rejected'), { status: 401 });
    if (response.status >= 400) {
      throw new Error(
        `Beatport API returned HTTP ${response.status}: ${JSON.stringify(response.data)}`,
      );
    }

    const data = response.data as { results?: unknown[]; count?: number; next?: unknown };
    const items = Array.isArray(data) ? data : (data.results ?? []);
    results.push(...items);

    const total = data?.count ?? results.length;
    if ((limit && results.length >= limit) || results.length >= total || !data?.next) break;

    page += 1;
    if (page > 10) break;
  }

  return results;
};

const requestTopTracks = async (genreId: number, count: number): Promise<BeatportTrack[]> => {
  const capped = Math.min(count, 100);
  const results = await requestAll(`${API_BASE_URL}/catalog/genres/${genreId}/top/${capped}/`, {});
  return normalizeApiTracks(results.slice(0, count));
};

export const fetchTopTracks = async (genreId: number, count = 100): Promise<BeatportTrack[]> => {
  try {
    return await requestTopTracks(genreId, count);
  } catch (error) {
    if ((error as { status?: number }).status === 401) {
      console.warn('Beatport token rejected. Re-authenticating once...');
      clearCachedToken();
      return await requestTopTracks(genreId, count);
    }
    throw error;
  }
};
