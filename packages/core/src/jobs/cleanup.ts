import { compareSongsAlreadyListened, findDuplicateTracks } from '../matching/index.js';
import type { Storage } from '../storage/types.js';
import type { TidalPort } from '../tidal/types.js';

export interface PlaylistSong {
  id: string;
  itemId: string | null;
  name: string;
  artist: string;
  [key: string]: unknown;
}

export interface CleanupPlan {
  toRemove: PlaylistSong[];
  listened: PlaylistSong[];
  duplicates: PlaylistSong[];
  survivors: PlaylistSong[];
}

export const joinArtists = (artists: string[]): string =>
  [...artists].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).join(', ');

/** Split a stored "A, B" artist string, sort it and join it back. */
export const sortArtistString = (artist: string): string =>
  joinArtists(
    artist
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  );

/**
 * Decide which playlist positions to delete.
 *
 * Unlike the original CLI, this keeps every occurrence: it deletes all
 * positions of a listened track and all extra occurrences of a duplicated one
 * in a single pass. The old code deduplicated by track id, so a track listed
 * three times needed three runs to disappear.
 */
export const planCleanup = (
  playlist: PlaylistSong[],
  history: { name: string; artist: string }[],
): CleanupPlan => {
  const listened = compareSongsAlreadyListened(playlist, history);
  const duplicates = findDuplicateTracks(playlist);

  const toRemove: PlaylistSong[] = [...listened];
  const removeSet = new Set<PlaylistSong>(listened);
  for (const duplicate of duplicates) {
    if (!removeSet.has(duplicate)) {
      removeSet.add(duplicate);
      toRemove.push(duplicate);
    }
  }

  return {
    toRemove,
    listened,
    duplicates,
    survivors: playlist.filter((song) => !removeSet.has(song)),
  };
};

export interface CleanupOptions {
  tidal: TidalPort;
  storage: Storage;
  playlistId: string;
  onLog?: (message: string) => void;
  onProgress?: (page: number) => void;
}

export interface CleanupResult {
  playlistSize: number;
  historySize: number;
  listened: number;
  duplicates: number;
  removed: number;
  survivors: PlaylistSong[];
}

/** Fetch the playlist, match it against the stored history and delete. */
export const runCleanup = async ({
  tidal,
  storage,
  playlistId,
  onLog = () => {},
  onProgress = () => {},
}: CleanupOptions): Promise<CleanupResult> => {
  const stored = await storage.getTracks();
  const history = stored.map((track) => ({
    name: track.name,
    artist: sortArtistString(track.artist),
  }));
  onLog(`History: ${history.length} track(s).`);

  const items = await tidal.getPlaylistItems(playlistId);
  onLog(`Playlist: ${items.length} item(s).`);
  if (!items.length) {
    return {
      playlistSize: 0,
      historySize: history.length,
      listened: 0,
      duplicates: 0,
      removed: 0,
      survivors: [],
    };
  }

  const details = await tidal.getTracks([...new Set(items.map((item) => item.id))]);
  const byId = new Map(details.map((detail) => [detail.id, detail]));

  const playlist: PlaylistSong[] = items.map((item) => {
    const detail = byId.get(item.id);
    return {
      id: item.id,
      itemId: item.itemId,
      name: detail?.fullTitle ?? '',
      artist: detail ? joinArtists(detail.artists) : '',
    };
  });

  onProgress(1);
  const plan = planCleanup(playlist, history);
  onLog(
    `Matched ${plan.listened.length} listened and ${plan.duplicates.length} duplicate item(s).`,
  );

  let removed = 0;
  if (plan.toRemove.length) {
    const result = await tidal.removeFromPlaylist(
      playlistId,
      plan.toRemove.map((song) => ({ id: song.id, itemId: song.itemId })),
    );
    removed = result.removed;
  }
  onLog(`Removed ${removed} item(s).`);

  return {
    playlistSize: playlist.length,
    historySize: history.length,
    listened: plan.listened.length,
    duplicates: plan.duplicates.length,
    removed,
    survivors: plan.survivors,
  };
};
