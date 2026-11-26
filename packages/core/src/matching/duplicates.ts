import type { TrackLike } from './types.js';
import { normalizeArtist, normalizeTitleKey } from './normalize.js';

/**
 * Return only the duplicate tracks, keeping the first occurrence in place.
 *
 * The key ignores case, diacritics, bracket style and artist order, but keeps
 * version content: "(Original Mix)" and "(Extended Mix)" are not duplicates.
 */
export const findDuplicateTracks = <T extends TrackLike>(tracks: T[]): T[] => {
  const seen = new Set<string>();
  const duplicates: T[] = [];

  for (const track of tracks) {
    const key = `${normalizeTitleKey(track.name)}|${normalizeArtist(track.artist)}`;
    if (seen.has(key)) duplicates.push(track);
    else seen.add(key);
  }

  return duplicates;
};
