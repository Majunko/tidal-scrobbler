import Fuse from 'fuse.js';
import type { TrackLike } from './types.js';
import {
  bracketNormalize,
  isArtistSetMatch,
  normalizeArtistSet,
  removeDiacritics,
  stripVersionMarkers,
} from './normalize.js';

/** A database row pre-computed into every comparison variant we use. */
interface IndexedEntry {
  raw: string;
  bracketNorm: string;
  noDiac: string;
  markerNorm: string;
  artists: Set<string>;
}

/**
 * Precompute the title variants used for matching: raw, bracket-normalized,
 * diacritics removed, and version-markers/brackets stripped (aligned with
 * `titleNormalize`).
 */
const titleVariants = (title: string) => {
  const raw = String(title ?? '');
  const noDiac = removeDiacritics(raw);
  return {
    raw,
    bracketNorm: bracketNormalize(raw),
    noDiac,
    markerNorm: stripVersionMarkers(noDiac)
      .replace(/[\[\](){}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase(),
  };
};

const buildEntry = (song: TrackLike): IndexedEntry => ({
  ...titleVariants(song.name),
  artists: normalizeArtistSet(song.artist),
});

/**
 * Return the songs already listened to.
 *
 * Exact variants are O(1) lookups against precomputed indexes. Fuzzy matching
 * (Fuse.js, very strict) is a fallback limited to short titles and only runs
 * for artists that actually appear in the database.
 */
export const compareSongsAlreadyListened = <T extends TrackLike>(
  tidalSongs: T[],
  dbSongs: TrackLike[],
): T[] => {
  if (!dbSongs.length) return [];

  const dbEntries = dbSongs.map(buildEntry);

  const buildIndex = (keyFn: (entry: IndexedEntry) => string): Map<string, IndexedEntry[]> => {
    const map = new Map<string, IndexedEntry[]>();
    for (const entry of dbEntries) {
      const key = keyFn(entry);
      const list = map.get(key);
      if (list) list.push(entry);
      else map.set(key, [entry]);
    }
    return map;
  };

  const rawIndex = buildIndex((entry) => entry.raw);
  const bracketIndex = buildIndex((entry) => entry.bracketNorm);
  const noDiacIndex = buildIndex((entry) => entry.noDiac);
  const markerIndex = buildIndex((entry) => entry.markerNorm);

  // Inverted artist index: a track can only match if it shares at least one
  // artist with a DB entry, which skips the expensive fuzzy search entirely.
  const artistIndex = new Map<string, IndexedEntry[]>();
  for (const entry of dbEntries) {
    for (const artist of entry.artists) {
      const list = artistIndex.get(artist);
      if (list) list.push(entry);
      else artistIndex.set(artist, [entry]);
    }
  }

  // Lazy per-artist Fuse index over that artist's unique short titles.
  const artistFuseCache = new Map<string, Fuse<string> | null>();
  const getArtistFuse = (artist: string): Fuse<string> | null => {
    if (artistFuseCache.has(artist)) return artistFuseCache.get(artist) ?? null;
    const entries = artistIndex.get(artist);
    let fuse: Fuse<string> | null = null;
    if (entries) {
      const titles = [
        ...new Set(entries.filter((entry) => entry.raw.length < 50).map((entry) => entry.noDiac)),
      ];
      if (titles.length) {
        fuse = new Fuse(titles, { includeScore: true, threshold: 0.05 });
      }
    }
    artistFuseCache.set(artist, fuse);
    return fuse;
  };

  const matchesIn = (list: IndexedEntry[] | undefined, artistSet: Set<string>): boolean => {
    if (!list) return false;
    for (const entry of list) {
      if (isArtistSetMatch(artistSet, entry.artists)) return true;
    }
    return false;
  };

  return tidalSongs.filter((tidalSong) => {
    const entry = buildEntry(tidalSong);
    const artistSet = entry.artists;
    if (artistSet.size === 0) return false;

    if (matchesIn(rawIndex.get(entry.raw), artistSet)) return true;
    if (matchesIn(bracketIndex.get(entry.bracketNorm), artistSet)) return true;
    if (matchesIn(noDiacIndex.get(entry.noDiac), artistSet)) return true;
    if (matchesIn(markerIndex.get(entry.markerNorm), artistSet)) return true;

    // Fuzzy fallback only for reasonably short titles.
    if (entry.raw.length >= 50) return false;

    let hasArtistOverlap = false;
    for (const artist of artistSet) {
      if (artistIndex.has(artist)) {
        hasArtistOverlap = true;
        break;
      }
    }
    if (!hasArtistOverlap) return false;

    const matchedTitles = new Set<string>();
    for (const artist of artistSet) {
      const fuse = getArtistFuse(artist);
      if (!fuse) continue;
      for (const result of fuse.search(entry.noDiac)) {
        matchedTitles.add(result.item);
      }
    }

    for (const title of matchedTitles) {
      if (matchesIn(noDiacIndex.get(title), artistSet)) return true;
    }

    return false;
  });
};
