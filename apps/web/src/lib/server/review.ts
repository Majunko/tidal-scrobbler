import {
  compareSongsAlreadyListened,
  parseTrackLine,
  type ImportItemRow,
  type Storage,
  type TidalPort,
  type TrackLike,
} from '@tidal/core';

export interface ReviewContext {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
}

interface CandidateLite {
  fullTitle?: string;
  artists?: string[];
}

const candidateSongs = (raw: string): TrackLike[] => {
  try {
    const parsed = JSON.parse(raw) as CandidateLite[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((candidate) => candidate?.fullTitle && candidate.artists?.length)
      .map((candidate) => ({
        name: String(candidate.fullTitle),
        artist: (candidate.artists ?? []).join(', '),
      }));
  } catch {
    return [];
  }
};

/**
 * Add the chosen Tidal track to the playlist and mark the item as imported.
 * If the track is already on the playlist (it may have been added by another
 * review item), skip the API call: no duplicate, the item just leaves the queue.
 */
export const resolveImportItem = async (
  { storage, tidal, playlistId }: ReviewContext,
  itemId: number,
  tidalId: string,
): Promise<void> => {
  const existing = await tidal.getPlaylistTrackIds(playlistId);
  if (!existing.has(String(tidalId))) {
    await tidal.addToPlaylist(playlistId, [tidalId]);
  }
  await storage.updateImportItem(itemId, { status: 'imported', tidalId });
};

/** Drop an ambiguous item without touching the playlist. */
export const dismissImportItem = async (storage: Storage, itemId: number): Promise<void> => {
  await storage.updateImportItem(itemId, { status: 'dismissed' });
};

/** The source "Name - Artist" line as a matchable song. */
const sourceLineSongs = (item: ImportItemRow): TrackLike[] => {
  const line = parseTrackLine(item.line);
  return line ? [{ name: line.name, artist: line.artist }] : [];
};

/** Source line plus every stored Tidal candidate for the item. */
const itemSongs = (item: ImportItemRow): TrackLike[] => [
  ...sourceLineSongs(item),
  ...candidateSongs(item.candidates),
];

/**
 * After importing new listens, drop review items that no longer need a
 * decision because the user listened to the track. A source line matches
 * through its own "Name - Artist" or through any of its scored candidates.
 * Not-found items only match through their source line: their candidates are
 * failed matches, so trusting them could drop the wrong song.
 *
 * One `compareSongsAlreadyListened` pass for the whole queue keeps the cost in
 * line with the cleanup matcher instead of rebuilding the history index per
 * item.
 */
export const dismissListenedReviewItems = async (
  storage: Storage,
  history: TrackLike[],
): Promise<number> => {
  if (!history.length) return 0;

  const [reviewItems, notfoundItems] = await Promise.all([
    storage.getImportItems('review'),
    storage.getImportItems('notfound'),
  ]);
  if (!reviewItems.length && !notfoundItems.length) return 0;

  const pending = [
    ...reviewItems.map((item) => ({ item, songs: itemSongs(item) })),
    ...notfoundItems.map((item) => ({ item, songs: sourceLineSongs(item) })),
  ].filter((entry) => entry.songs.length > 0);

  if (!pending.length) return 0;

  const matched = new Set(
    compareSongsAlreadyListened(
      pending.flatMap((entry) => entry.songs),
      history,
    ),
  );

  let dismissed = 0;
  for (const entry of pending) {
    if (!entry.songs.some((song) => matched.has(song))) continue;
    await storage.updateImportItem(entry.item.id, { status: 'dismissed' });
    dismissed += 1;
  }
  return dismissed;
};

/** Items waiting in the review queue: ambiguous picks plus not-found tracks. */
export const countReviewQueue = async (storage: Storage): Promise<number> => {
  const [review, notfound] = await Promise.all([
    storage.countImportItems('review'),
    storage.countImportItems('notfound'),
  ]);
  return review + notfound;
};

/**
 * Tracks that already have an open review item (`review` or `notfound`) must
 * not be searched and inserted again. A dismissed item only blocks the track
 * when the song already appears in the listening history; a manual dismissal
 * that was never listened is retried on the next run.
 */
export const findTracksAlreadyQueued = async <T extends TrackLike>(
  storage: Storage,
  tracks: T[],
  history: TrackLike[],
): Promise<T[]> => {
  if (!tracks.length) return [];

  const [reviewItems, notfoundItems, dismissedItems] = await Promise.all([
    storage.getImportItems('review'),
    storage.getImportItems('notfound'),
    storage.getImportItems('dismissed'),
  ]);
  if (!reviewItems.length && !notfoundItems.length && !dismissedItems.length) return [];

  const dismissed = dismissedItems
    .map((item) => ({ item, songs: itemSongs(item) }))
    .filter((entry) => entry.songs.length > 0);
  const listenedDismissed = new Set(
    compareSongsAlreadyListened(
      dismissed.flatMap((entry) => entry.songs),
      history,
    ),
  );
  const dismissedListened = dismissed.filter((entry) =>
    entry.songs.some((song) => listenedDismissed.has(song)),
  );

  const blockedSongs: TrackLike[] = [
    ...reviewItems.flatMap(itemSongs),
    ...notfoundItems.flatMap(sourceLineSongs),
    ...dismissedListened.flatMap((entry) => entry.songs),
  ];
  if (!blockedSongs.length) return [];

  return compareSongsAlreadyListened(tracks, blockedSongs);
};
