export type { TrackLike } from './types.js';
export {
  bracketNormalize,
  isArtistSetMatch,
  normalize,
  normalizeArtist,
  normalizeArtistSet,
  normalizeTitleKey,
  removeDiacritics,
  stripInvisible,
  stripVersionMarkers,
  titleNormalize,
} from './normalize.js';
export { compareSongsAlreadyListened } from './compare.js';
export { findDuplicateTracks } from './duplicates.js';
