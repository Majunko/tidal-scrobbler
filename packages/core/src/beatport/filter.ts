import type { TrackLike } from '../matching/types.js';
import { compareSongsAlreadyListened } from '../matching/compare.js';
import type { BeatportTrack } from './types.js';

export const beatportTrackKey = (track: BeatportTrack): string =>
  `${track.name}|||${track.artist.join(', ')}`;

export interface DedupedBeatportTracks {
  tracks: BeatportTrack[];
  /** How many tracks were repeated across the fetched lists. */
  duplicates: number;
}

/** Merge several genre lists, keeping the first occurrence of each track. */
export const dedupeBeatportTracks = (lists: BeatportTrack[][]): DedupedBeatportTracks => {
  const tracks: BeatportTrack[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const list of lists) {
    for (const track of list) {
      const key = beatportTrackKey(track);
      if (seen.has(key)) {
        duplicates += 1;
        continue;
      }
      seen.add(key);
      tracks.push(track);
    }
  }

  return { tracks, duplicates };
};

export interface BeatportFilterInput {
  tracks: BeatportTrack[];
  /** Listening history rows (`name` + artist string). */
  history: TrackLike[];
  /** Tracks currently on the playlist (`name` + artist string). */
  playlist: TrackLike[];
}

export interface BeatportFilterResult {
  /** Already on the playlist; they would be removed by a cleanup anyway. */
  onPlaylist: BeatportTrack[];
  /** Already in the listening history. */
  listened: BeatportTrack[];
  /** Safe to search on Tidal and add. */
  pending: BeatportTrack[];
}

/**
 * Same order as the CLI: first drop what is already on the playlist, then
 * what is in the history, and everything left is pending. A track that is both
 * counts as `onPlaylist` only, so the reports match the CLI.
 */
export const filterBeatportTracks = ({
  tracks,
  history,
  playlist,
}: BeatportFilterInput): BeatportFilterResult => {
  const onPlaylist = playlist.length ? compareSongsAlreadyListened(tracks, playlist) : [];
  const onPlaylistKeys = new Set(onPlaylist.map(beatportTrackKey));
  const remaining = tracks.filter((track) => !onPlaylistKeys.has(beatportTrackKey(track)));

  const listened = history.length ? compareSongsAlreadyListened(remaining, history) : [];
  const listenedKeys = new Set(listened.map(beatportTrackKey));
  const pending = remaining.filter((track) => !listenedKeys.has(beatportTrackKey(track)));

  return { onPlaylist, listened, pending };
};

/** Convert to the `Name - Artist` line the Tidal import expects. */
export const beatportLine = (track: BeatportTrack): string =>
  `${track.name} - ${track.artist.join(', ')}`;
