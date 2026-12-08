export type PlaylistSort = 'name' | 'modified' | 'tracks';

export interface SortablePlaylist {
  title: string;
  lastModifiedAt: string | null;
  numberOfItems: number | null;
}

/**
 * Normalise metadata that may be absent (`undefined`) because an older core
 * build or the API omitted it. Without this, `undefined !== null` made the
 * "Most tracks" option appear while every item compared as -1, so the order
 * silently fell back to the name tie-breaker.
 */
const dateOf = (value: string | null | undefined): number => {
  if (typeof value !== 'string' || !value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const countOf = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const byName = (a: SortablePlaylist, b: SortablePlaylist): number =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

/**
 * Sort playlists for the picker. Missing metadata sorts last in every mode,
 * and name is always the tie-breaker so the order is stable.
 *
 * If no playlist carries a date (or a track count), the server order is kept:
 * the request asks Tidal for `-lastModifiedAt`, so that order is already the
 * right one and re-sorting by a missing field would silently fall back to
 * alphabetical.
 */
export const sortPlaylists = <T extends SortablePlaylist>(items: T[], sort: PlaylistSort): T[] => {
  const copy = [...items];

  if (sort === 'modified') {
    if (!copy.some((item) => dateOf(item.lastModifiedAt) > 0)) return copy;
    copy.sort((a, b) => dateOf(b.lastModifiedAt) - dateOf(a.lastModifiedAt) || byName(a, b));
  } else if (sort === 'tracks') {
    if (!copy.some((item) => countOf(item.numberOfItems) !== null)) return copy;
    copy.sort(
      (a, b) => (countOf(b.numberOfItems) ?? -1) - (countOf(a.numberOfItems) ?? -1) || byName(a, b),
    );
  } else {
    copy.sort(byName);
  }

  return copy;
};
