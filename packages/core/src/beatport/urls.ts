/**
 * One Beatport genre top-100. The CLI kept these in `beatport_urls.txt`; the
 * web app stores the same plain-text list in the database.
 */
export const DEFAULT_BEATPORT_URLS = [
  'https://www.beatport.com/genre/techno-raw-deep-hypnotic/92/top-100',
];

const GENRE_ID_FROM_URL = /\/genre\/[^/]+\/(\d+)\/top-100\/?$/i;
export const MAX_BEATPORT_URLS = 20;

/** `.../genre/techno/92/top-100` -> 92. */
export const genreIdFromUrl = (url: string): number | null => {
  const match = url.trim().match(GENRE_ID_FROM_URL);
  const id = match?.[1] ? Number(match[1]) : Number.NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
};

export interface ParsedBeatportUrls {
  urls: string[];
  /** Lines that are not a Beatport genre top-100 URL. */
  rejected: string[];
}

/**
 * Parse the textarea used instead of `beatport_urls.txt`: one URL per line,
 * `#` comments allowed, duplicates (same genre id) collapsed, order preserved.
 */
export const parseBeatportUrls = (text: string): ParsedBeatportUrls => {
  const urls: string[] = [];
  const rejected: string[] = [];
  const seen = new Set<number>();

  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const genreId = genreIdFromUrl(line);
    if (genreId === null) {
      rejected.push(line);
      continue;
    }
    if (seen.has(genreId)) continue;
    if (urls.length >= MAX_BEATPORT_URLS) break;

    seen.add(genreId);
    urls.push(line);
  }

  return { urls, rejected };
};

export const formatBeatportUrls = (urls: string[]): string => urls.join('\n');
