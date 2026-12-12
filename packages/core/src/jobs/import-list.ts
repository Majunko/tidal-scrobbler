import {
  classifyCandidate,
  cleanQuery,
  dedupeMatches,
  diacriticless,
  dropParenGroups,
  sameStrictTitle,
  scoreCandidates,
  type CandidateTrack,
  type ScoredCandidate,
} from '../matching/index.js';
import type { TidalPort } from '../tidal/types.js';
import type { ParsedTrackLine } from '../utils/track-line.js';

export const SEARCH_CONCURRENCY = 3;

export type ImportStatus = 'imported' | 'review' | 'notfound';

export interface ClassifiedLine {
  line: string;
  name: string;
  artist: string;
  status: ImportStatus;
  tidalId: string | null;
  candidates: ScoredCandidate[];
}

export interface ClassifyLinesOptions {
  tidal: TidalPort;
  lines: ParsedTrackLine[];
  concurrency?: number;
  onProgress?: (done: number, total: number, line: string) => void;
}

export interface ClassifyLinesResult {
  items: ClassifiedLine[];
  failedSearches: number;
}

/**
 * Different source lines can resolve to the same Tidal id. The playlist API
 * dedupes ids, so reports must reflect that too.
 */
export const uniqueImports = <T extends { id: string }>(imported: T[]): T[] => {
  const seen = new Set<string>();
  return imported.filter((entry) => {
    const key = String(entry.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Runs `fn` over items with bounded concurrency, preserving input order. */
export const mapLimit = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await fn(items[current] as T, current);
    }
  });
  await Promise.all(workers);
  return results;
};

/**
 * Search Tidal with a cascade of queries, stopping early when the result is
 * decisive. Returns every candidate with its title/artist verdict.
 */
export const findCandidates = async (
  tidal: TidalPort,
  name: string,
  artist: string,
): Promise<{ scored: ScoredCandidate[]; failedSearches: number }> => {
  const seen = new Map<string, CandidateTrack>();
  const add = (tracks: CandidateTrack[]): void => {
    for (const track of tracks) {
      if (!seen.has(track.id)) seen.set(track.id, track);
    }
  };

  const cleanName = cleanQuery(name);
  const cleanArtist = cleanQuery(artist);

  const queries = [`${cleanName} ${cleanArtist}`, cleanArtist, cleanName]
    .map((query) => query.trim())
    .filter(Boolean);
  const bareCombined = `${dropParenGroups(name)} ${dropParenGroups(artist)}`.trim();
  if (bareCombined && !queries.includes(bareCombined)) queries.push(bareCombined);

  let foundExact = false;
  let failedSearches = 0;

  for (const query of queries) {
    try {
      add(await tidal.searchTracks(query));
    } catch {
      failedSearches += 1;
    }

    const matches = scoreCandidates([...seen.values()], name, artist).filter(
      (candidate) => candidate.artistOk && candidate.titleOk,
    );
    const distinct = dedupeMatches(matches);

    if (distinct.length === 1 && sameStrictTitle(name, distinct[0] as CandidateTrack)) {
      foundExact = true;
      break;
    }
    if (distinct.length > 1) break;
  }

  if (!foundExact) {
    try {
      add(await tidal.searchTracks(cleanArtist, { limit: 50 }));
    } catch {
      failedSearches += 1;
    }

    const plainName = diacriticless(cleanName);
    const plainArtist = diacriticless(cleanArtist);
    if (plainName !== cleanName || plainArtist !== cleanArtist) {
      try {
        add(await tidal.searchTracks(`${plainName} ${plainArtist}`.trim()));
      } catch {
        failedSearches += 1;
      }
    }
  }

  const missingArtists = [...seen.values()].filter((candidate) => candidate.artists.length === 0);
  if (missingArtists.length) {
    const details = await Promise.all(
      missingArtists.map((candidate) => tidal.getTrackDetails(candidate.id).catch(() => null)),
    );
    for (const detail of details) {
      if (detail?.artists.length) {
        const existing = seen.get(detail.id);
        if (existing) seen.set(detail.id, { ...existing, artists: detail.artists });
      }
    }
  }

  return { scored: scoreCandidates([...seen.values()], name, artist), failedSearches };
};

/**
 * Classify a pasted list into imported / review / notfound.
 *
 * Pure orchestration: no filesystem, no playlist writes. The CLI writes the
 * classification to text files; the web stores it in SQLite.
 */
export const classifyLines = async ({
  tidal,
  lines,
  concurrency = SEARCH_CONCURRENCY,
  onProgress,
}: ClassifyLinesOptions): Promise<ClassifyLinesResult> => {
  let done = 0;
  let failedSearches = 0;

  const items = await mapLimit(lines, concurrency, async (entry) => {
    const result = await findCandidates(tidal, entry.name, entry.artist);
    failedSearches += result.failedSearches;

    const decision = classifyCandidate(result.scored);
    const status: ImportStatus =
      decision.type === 'import' ? 'imported' : decision.type === 'review' ? 'review' : 'notfound';

    done += 1;
    onProgress?.(done, lines.length, entry.line);

    return {
      line: entry.line,
      name: entry.name,
      artist: entry.artist,
      status,
      tidalId: decision.type === 'import' ? decision.id : null,
      candidates: result.scored.slice(0, 5),
    } satisfies ClassifiedLine;
  });

  return { items, failedSearches };
};
