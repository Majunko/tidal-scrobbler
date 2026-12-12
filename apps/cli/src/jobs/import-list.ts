import fs from 'node:fs';
import { join } from 'node:path';
import {
  classifyLines,
  parseTrackLine,
  uniqueImports,
  type ScoredCandidate,
  type TidalPort,
} from '@tidal/core';

const IMPORTED_FILE = 'tidal_imported.txt';
const REVIEW_FILE = 'tidal_needs_review.txt';
const NOT_FOUND_FILE = 'tidal_not_found.txt';

const formatCandidates = (candidates: ScoredCandidate[]): string =>
  candidates
    .map((candidate, index) => {
      const artists = candidate.artists.join(', ') || '?';
      return `  [${index + 1}] ${candidate.fullTitle || '?'} - ${artists} (id: ${candidate.id}) [title ${
        candidate.titleOk ? 'OK' : 'NO'
      } | artist ${candidate.artistOk ? 'OK' : 'NO'}]`;
    })
    .join('\n');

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
  concurrency,
  outputDir = '.',
  onLog = () => {},
  onProgress = () => {},
}: ImportListOptions): Promise<ImportListResult> => {
  const empty = {
    total: 0,
    imported: [],
    review: [],
    notFound: [],
    added: 0,
    alreadyPresent: 0,
    failedSearches: 0,
  };

  if (!fs.existsSync(sourceFile)) {
    onLog(`No ${sourceFile} found. Nothing to do.`);
    return empty;
  }

  const lines = fs
    .readFileSync(sourceFile, 'utf8')
    .split('\n')
    .map(parseTrackLine)
    .filter((line): line is NonNullable<typeof line> => Boolean(line));

  if (!lines.length) {
    onLog(`No valid "Name - Artist" lines in ${sourceFile}.`);
    return empty;
  }

  const started = Date.now();
  onLog(`Classifying ${lines.length} line(s)…`);

  const { items, failedSearches } = await classifyLines({
    tidal,
    lines,
    concurrency,
    onProgress: (done, total) => onProgress(done, total),
  });

  const importedLines = items
    .filter((item) => item.status === 'imported' && item.tidalId)
    .map((item) => ({ line: item.line, id: item.tidalId as string }));
  const imported = uniqueImports(importedLines);
  const duplicateImports = importedLines.length - imported.length;
  const review = items
    .filter((item) => item.status === 'review')
    .map((item) => ({ line: item.line, candidates: item.candidates }));
  const notFound = items.filter((item) => item.status === 'notfound').map((item) => item.line);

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
  onLog(`Duplicates:   ${duplicateImports}`);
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
