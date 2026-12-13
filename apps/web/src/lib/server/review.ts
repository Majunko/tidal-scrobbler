import type { Storage, TidalPort } from '@tidal/core';

export interface ReviewContext {
  storage: Storage;
  tidal: TidalPort;
  playlistId: string;
}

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
