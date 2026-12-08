export type PlaylistSort = 'name' | 'modified' | 'tracks';

export interface SortablePlaylist {
  title: string;
  lastModifiedAt: string | null;
  numberOfItems: number | null;
}

const timestamp = (value: string | null): number => {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const byName = (a: SortablePlaylist, b: SortablePlaylist): number =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

/**
 * Sort playlists for the picker. Missing metadata sorts last in every mode,
 * and name is always the tie-breaker so the order is stable.
 */
export const sortPlaylists = <T extends SortablePlaylist>(items: T[], sort: PlaylistSort): T[] => {
  const copy = [...items];

  if (sort === 'modified') {
    copy.sort((a, b) => timestamp(b.lastModifiedAt) - timestamp(a.lastModifiedAt) || byName(a, b));
  } else if (sort === 'tracks') {
    copy.sort((a, b) => (b.numberOfItems ?? -1) - (a.numberOfItems ?? -1) || byName(a, b));
  } else {
    copy.sort(byName);
  }

  return copy;
};
