/**
 * Normalization helpers used to compare metadata coming from different sources
 * (Tidal, Last.fm, ListenBrainz, a pasted list).
 *
 * Everything here is pure and dependency-free.
 */

// Zero-width chars are matched on purpose: that is exactly what we strip.
// eslint-disable-next-line no-misleading-character-class
const INVISIBLE_CHARS = /[\u200b\u200c\u200d\u00ad\ufeff\u2060\u2061\u2062\u2063\u2064]/g;
const VARIATION_SELECTORS = /[\ufe00-\ufe0f]/g;

/** Remove zero-width and other invisible control characters. */
export const stripInvisible = (value?: string | null): string =>
  String(value ?? '')
    .replace(INVISIBLE_CHARS, '')
    .replace(VARIATION_SELECTORS, '');

// Letters with strokes/overlays that have NO canonical decomposition in Unicode
// (so NFD cannot strip them): ø/Ø, ł/Ł, đ/Đ, ħ/Ħ, dotless i.
const DIACRITIC_ALIASES: Record<string, string> = {
  ø: 'o',
  Ø: 'O',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ħ: 'h',
  Ħ: 'H',
  ı: 'i',
};

/**
 * Remove diacritics (accents), invisible characters and NFKC-normalize
 * (full-width -> ASCII).
 */
export const removeDiacritics = (value?: string | null): string =>
  stripInvisible(value)
    .normalize('NFKC')
    .replace(/[øØłŁđĐħĦı]/g, (ch) => DIACRITIC_ALIASES[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/**
 * Canonical key used for storage and duplicate detection: diacritics and
 * invisible chars stripped, whitespace collapsed, lowercased.
 */
export const normalize = (value?: string | null): string =>
  removeDiacritics(value).replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Remove version markers such as "(Radio Edit)", "[album version]" or
 * "(radio mix)" so they compare equal.
 *
 * The regex is built inline on every call on purpose: a module-level `/g` regex
 * leaks `lastIndex` between calls and breaks in subtle ways if anything ever
 * uses `.test()` or `.exec()` on it. Requires brackets, so a bare "Radio Edit"
 * is intentionally left untouched.
 */
export const stripVersionMarkers = (value: string): string =>
  value.replace(
    /\s*(?:\[|\()\s*(radio edit|single edit|album version|radio mix)\s*(?:\]|\))\s*/gi,
    ' ',
  );

/** Normalize brackets/parentheses so `(X)` and `[X]` compare equal. */
export const bracketNormalize = (title?: string | null): string =>
  String(title ?? '')
    .replace(/\[|\(/g, '[')
    .replace(/\]|\)/g, ']');

/**
 * Title key used for dedup: on top of `normalize`, unifies version-marker
 * formatting. Remaining brackets are dropped but their content kept, so
 * "(Original Mix)" and "(Extended Mix)" stay distinct.
 */
export const titleNormalize = (value?: string | null): string =>
  stripVersionMarkers(normalize(value))
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Canonical title key used for exact title comparisons and duplicate detection.
 */
export const normalizeTitleKey = (title?: string | null): string =>
  bracketNormalize(removeDiacritics(title)).replace(/\s+/g, ' ').trim().toLowerCase();

const splitArtists = (artist?: string | string[] | null): string[] => {
  if (!artist) return [];
  const value = Array.isArray(artist) ? artist.join(', ') : String(artist);
  return value
    .replace(/(\s*&\s*|,\s*)/g, ',')
    .split(',')
    .map((name) => removeDiacritics(name.trim().toLowerCase()))
    .filter(Boolean);
};

/**
 * Normalize an artist string: split on commas/ampersands, sort and join, so
 * "B, A" and "A & B" produce the same key.
 */
export const normalizeArtist = (artist?: string | string[] | null): string =>
  splitArtists(artist).sort().join(',');

/** Normalize an artist string into a set of individual, sorted artist names. */
export const normalizeArtistSet = (artist?: string | string[] | null): Set<string> =>
  new Set(splitArtists(artist));

const isSubset = (a: Set<string>, b: Set<string>): boolean => {
  if (a.size === 0) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
};

/**
 * True when both sets share artists in either direction, so "Kölsch" matches
 * "Kölsch, Tiga" (a featured artist on the other side).
 */
export const isArtistSetMatch = (a: Set<string>, b: Set<string>): boolean => {
  if (a.size === 0 || b.size === 0) return false;
  if (a.size === b.size) return isSubset(a, b);
  return isSubset(a, b) || isSubset(b, a);
};
