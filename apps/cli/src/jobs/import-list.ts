import fs from 'node:fs';
import { join } from 'node:path';
import {
  classifyCandidate,
  cleanQuery,
  dedupeMatches,
  diacriticless,
  dropParenGroups,
  parseTrackLine,
  sameStrictTitle,
  scoreCandidates,
  type CandidateTrack,
  type ScoredCandidate,
  type TidalPort,
} from '@tidal/core';

const IMPORTED_FILE = 'tidal_imported.txt';
const REVIEW_FILE = 'tidal_needs_review.txt';
const NOT_FOUND_FILE = 'tidal_not_found.txt';

const SEARCH_CONCURRENCY = 3;

export interface ImportListOptions {
  tidal: TidalPort;
  playlistId: string;
  sourceFile: string;
  dryRun?: boolean;
  concurrency?: number;
  outputDir?: string;
  onLog?: (message: string) => void;
  onProgress?: (done: number, total: number) => void;
}

export interface ImportListResult {
  total: number;
  imported: { line: string; id: string }[];
  review: { line: string; candidates: ScoredCandidate[] }[];
  notFound: string[];
  added: number;
  alreadyPresent: number;
  failedSearches: number;
}

const formatCandidates = (candidates: ScoredCandidate[]): string =>
  candidates
    .map((candidate, index) => {
      const artists = candidate.artists.join(', ') || '?';
      return `  [${index + 1}] ${candidate.fullTitle || '?'} - ${artists} (id: ${candidate.id}) [title ${
        candidate.titleOk ? 'OK' : 'NO'
      } | artist ${candidate.artistOk ? 'OK' : 'NO'}]`;
    })
    .join('\n');

/** Runs `fn` over items with bounded concurrency, preserving input order. */
const mapLimit = async <T, R>(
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
const findCandidates = async (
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
 * Classify every line of `sourceFile` and add the unambiguous matches to the
 * playlist. Ambiguous lines go to the review file with their scored
 * candidates, so a human can decide.
 */
export const runImportList = async ({
  tidal,
  playlistId,
  sourceFile,
  dryRun = false,
  concurrency = SEARCH_CONCURRENCY,
  outputDir = '.',
  onLog = () => {},
  onProgress = () => {},
}: ImportListOptions): Promise<ImportListResult> => {
  if (!fs.existsSync(sourceFile)) {
    onLog(`No ${sourceFile} found. Nothing to do.`);
    return {
      total: 0,
      imported: [],
      review: [],
      notFound: [],
      added: 0,
      alreadyPresent: 0,
      failedSearches: 0,
    };
  }

  const lines = fs
    .readFileSync(sourceFile, 'utf8')
    .split('\n')
    .map(parseTrackLine)
    .filter((line): line is NonNullable<typeof line> => Boolean(line));

  if (!lines.length) {
    onLog(`No valid "Name - Artist" lines in ${sourceFile}.`);
    return {
      total: 0,
      imported: [],
      review: [],
      notFound: [],
      added: 0,
      alreadyPresent: 0,
      failedSearches: 0,
    };
  }

  let done = 0;
  let failedSearches = 0;
  const started = Date.now();

  const classified = await mapLimit(lines, concurrency, async (entry) => {
    const result = await findCandidates(tidal, entry.name, entry.artist);
    failedSearches += result.failedSearches;
    done += 1;
    onProgress(done, lines.length);
    return { line: entry.line, scored: result.scored };
  });

  const imported: ImportListResult['imported'] = [];
  const review: ImportListResult['review'] = [];
  const notFound: string[] = [];

  for (const item of classified) {
    const decision = classifyCandidate(item.scored);
    if (decision.type === 'import') imported.push({ line: item.line, id: decision.id });
    else if (decision.type === 'review') {
      review.push({ line: item.line, candidates: item.scored.slice(0, 5) });
    } else notFound.push(item.line);
  }

  fs.writeFileSync(
    join(outputDir, IMPORTED_FILE),
    imported.map((entry) => entry.line).join('\n') + (imported.length ? '\n' : ''),
  );
  fs.writeFileSync(
    join(outputDir, NOT_FOUND_FILE),
    notFound.join('\n') + (notFound.length ? '\n' : ''),
  );
  const reviewBlocks = review
    .map((entry) => `SOURCE: ${entry.line}\n${formatCandidates(entry.candidates)}`)
    .join('\n');
  fs.writeFileSync(join(outputDir, REVIEW_FILE), reviewBlocks + (reviewBlocks ? '\n' : ''));

  onLog('--- Stats ---');
  onLog(`Total:        ${lines.length}`);
  onLog(`Imported:     ${imported.length}`);
  onLog(`Needs review: ${review.length}`);
  onLog(`Not found:    ${notFound.length}`);
  onLog(`Requests:     ${tidal.getRequestCount()}`);
  onLog(`Elapsed:      ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (failedSearches) onLog(`Failed searches (skipped): ${failedSearches}`);

  if (dryRun) {
    return {
      total: lines.length,
      imported,
      review,
      notFound,
      added: 0,
      alreadyPresent: 0,
      failedSearches,
    };
  }

  const existing = await tidal.getPlaylistTrackIds(playlistId);
  const toAdd = imported.filter((entry) => !existing.has(String(entry.id)));
  const alreadyPresent = imported.length - toAdd.length;

  let added = 0;
  if (toAdd.length) {
    added = (
      await tidal.addToPlaylist(
        playlistId,
        toAdd.map((entry) => entry.id),
      )
    ).added;
  }

  fs.rmSync(sourceFile, { force: true });
  fs.rmSync(join(outputDir, 'beatport_scraped.txt'), { force: true });

  return {
    total: lines.length,
    imported,
    review,
    notFound,
    added,
    alreadyPresent,
    failedSearches,
  };
};
