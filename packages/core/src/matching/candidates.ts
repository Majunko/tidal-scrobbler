import Fuse from 'fuse.js';
import {
  isArtistSetMatch,
  normalizeArtistSet,
  normalizeTitleKey,
  removeDiacritics,
  stripInvisible,
} from './normalize.js';

/** A Tidal search result. Mirrors `TrackDetails` without importing the port. */
export interface CandidateTrack {
  id: string;
  title: string;
  version: string;
  fullTitle: string;
  artists: string[];
}

export interface ScoredCandidate extends CandidateTrack {
  titleOk: boolean;
  artistOk: boolean;
}

export type Classification =
  | { type: 'import'; id: string }
  | { type: 'review' }
  | { type: 'notfound' };

const MIX_KEYWORDS =
  /(mix|edit|remix|version|dub|reprise|rework|repaint|acapella|instrumental|radio|extended|club|original|vocal|bonus|intro|outro|clean|dirty)/i;

const normalizeTitle = normalizeTitleKey;

/**
 * Clean a search term for the Tidal API: strip invisible characters and
 * neutralize brackets (Tidal returns 0 results for queries with `()[]{}`),
 * keeping the inner content.
 */
export const cleanQuery = (text?: string | null): string =>
  stripInvisible(text)
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Stricter fallback query that drops parenthetical groups entirely. */
export const dropParenGroups = (text?: string | null): string =>
  stripInvisible(text)
    .replace(/(?:\[|\()(?:[^\])])*(?:\]|\))/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const diacriticless = (text?: string | null): string =>
  removeDiacritics(text).replace(/\s+/g, ' ').trim();

/**
 * Remove mix/remix/version markers so a title from another source can be
 * matched against a differently-named Tidal version.
 */
export const stripMixMarkers = (title?: string | null): string => {
  let value = stripInvisible(title);
  value = value.replace(/(?:\[|\()(?:[^\])])*(?:\]|\))/g, (match) =>
    MIX_KEYWORDS.test(match) ? ' ' : match,
  );
  value = value.replace(/\s*[-–—]\s*[^-–—]+$/g, (match) =>
    MIX_KEYWORDS.test(match) ? ' ' : match,
  );
  return value.replace(/\s+/g, ' ').trim();
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const candidateVersionText = (track: CandidateTrack): string => {
  if (track.version) return track.version;
  const match = normalizeTitle(track.title).match(/\[[^\]]*\]$/);
  if (!match) return '';
  const inner = match[0].replace(/\[|\]/g, '');
  return MIX_KEYWORDS.test(inner) ? inner : '';
};

/**
 * Strip a known version text from the end of a normalized title, repeatedly,
 * so a version appended both bare and parenthesized reduces to the base title.
 */
export const stripTrailingVersion = (titleKey: string, versionText: string): string | null => {
  if (!versionText) return null;
  const version = normalizeTitle(versionText);
  if (!version || titleKey === version) return null;

  const pattern = new RegExp(`(?:\\s*[-–—:\\s]+)?\\[?\\s*${escapeRegExp(version)}\\s*\\]?$`);
  let current = titleKey;
  for (;;) {
    const match = current.match(pattern);
    if (!match) break;
    const remainder = current.slice(0, match.index).trim();
    if (!remainder || remainder === current) break;
    current = remainder;
  }
  return current !== titleKey ? current : null;
};

/** True when a normalized title carries a mix/version marker that stripMixMarkers would remove. */
const hasVersionMarker = (titleKey: string): boolean => stripMixMarkers(titleKey) !== titleKey;

/**
 * Strict title comparison. Exact full titles win, including versions stored in
 * the Tidal title. A versioned Tidal edition only matches a source name that
 * carries that same version, and a versionless edition never absorbs a request
 * for a specific mix; otherwise every edition collapses onto the first result.
 */
export const sameStrictTitle = (sourceName: string, candidate: CandidateTrack): boolean => {
  const a = normalizeTitle(sourceName);
  const b = normalizeTitle(candidate.fullTitle);
  if (!a || !b) return false;
  if (a === b) return true;

  const baseTitle = candidate.title ? normalizeTitle(candidate.title) : null;
  const versionText = candidateVersionText(candidate);

  // "Säurebad Deat Marotta Remix" vs title "Säurebad" + version "Deat Marotta
  // Remix"; also "Rings Of Light - Extended Knarz Mix" vs title "Rings Of Light
  // - Extended" + version "Knarz Mix".
  if (versionText) {
    const aVersion = stripTrailingVersion(a, versionText);
    return Boolean(aVersion && baseTitle && aVersion === baseTitle);
  }

  if (hasVersionMarker(a)) return false;

  const aStripped = stripMixMarkers(a);
  const bStripped = stripMixMarkers(b);
  return Boolean(aStripped && bStripped && aStripped === bStripped);
};

/** Strict match first, then a very strict fuzzy fallback for short titles. */
export const titleMatch = (sourceName: string, candidate: CandidateTrack): boolean => {
  if (sameStrictTitle(sourceName, candidate)) return true;

  const a = normalizeTitle(sourceName);
  const b = normalizeTitle(candidate.fullTitle);
  if (!a || !b) return false;

  // Fuzzy is for spelling/punctuation drift within one edition, not for
  // bridging different versions; strict matching already rejected those.
  if (hasVersionMarker(a) || hasVersionMarker(b) || candidateVersionText(candidate)) {
    return false;
  }

  if (a.length > 60 || b.length > 60) return false;

  const fuse = new Fuse([b], { includeScore: true, threshold: 0.05 });
  const [result] = fuse.search(a);
  return Boolean(result && result.score !== undefined && result.score <= 0.05);
};

/**
 * Key that ignores artist order/casing and bracket formatting, but keeps the
 * version text: "Foo" and "Foo (Extended Mix)" are different editions, not two
 * ids for one track. Duplicate releases of the same edition still collapse.
 */
export const candidateMatchKey = (candidate: CandidateTrack): string => {
  const title = normalizeTitle(candidate.fullTitle)
    .replace(/\[|\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const artists = [...normalizeArtistSet(candidate.artists)].sort().join(',');
  return `${title}|${artists}`;
};

export const dedupeMatches = <T extends CandidateTrack>(matches: T[]): T[] => {
  const seen = new Map<string, T>();
  for (const match of matches) {
    const key = candidateMatchKey(match);
    if (!seen.has(key)) seen.set(key, match);
  }
  return [...seen.values()];
};

export const scoreCandidates = (
  candidates: CandidateTrack[],
  name: string,
  artist: string,
): ScoredCandidate[] =>
  candidates.map((candidate) => ({
    ...candidate,
    artistOk: isArtistSetMatch(normalizeArtistSet(artist), normalizeArtistSet(candidate.artists)),
    titleOk: titleMatch(name, candidate),
  }));

/**
 * Decide what to do with a scored candidate list.
 *
 * Two Tidal ids for the same title+artists are the same track (released on two
 * albums), so they count as one import rather than a false "needs review".
 */
export const classifyCandidate = (scored: ScoredCandidate[]): Classification => {
  const matches = scored.filter((candidate) => candidate.artistOk && candidate.titleOk);
  const distinct = dedupeMatches(matches);

  if (distinct.length === 1) return { type: 'import', id: distinct[0]!.id };
  if (matches.length > 1 || scored.some((candidate) => candidate.titleOk && !candidate.artistOk)) {
    return { type: 'review' };
  }
  return { type: 'notfound' };
};
