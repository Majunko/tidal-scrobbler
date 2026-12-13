import {
  compareSongsAlreadyListened,
  parseTrackLine,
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

/**
 * After importing new listens, drop review items that no longer need a
 * decision because the user listened to the track. A source line matches
 * through its own "Name - Artist" or through any of its scored candidates.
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

  const items = await storage.getImportItems('review');
  if (!items.length) return 0;

  const pending = items
    .map((item) => {
      const line = parseTrackLine(item.line);
      const songs: TrackLike[] = [
        ...(line ? [{ name: line.name, artist: line.artist }] : []),
        ...candidateSongs(item.candidates),
      ];
      return { item, songs };
    })
    .filter((entry) => entry.songs.length > 0);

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
