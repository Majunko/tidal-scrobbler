import { chunkArray } from '../utils/chunk.js';
import type {
  AddResult,
  PlaylistItem,
  PlaylistSummary,
  RemoveResult,
  TidalPort,
  TrackDetails,
} from './types.js';

export interface FakeTrack {
  id: string;
  name: string;
  artist: string | string[];
}

export interface FakeTidalOptions {
  playlist?: FakeTrack[];
  catalogue?: FakeTrack[];
  /** Artificial latency so job progress is visible in the demo. */
  latencyMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
  playlistId?: string;
  playlistTitle?: string;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const splitArtists = (artist: string | string[]): string[] => {
  if (Array.isArray(artist)) return artist;
  return artist
    .split(/\s*,\s*|\s+&\s+/)
    .map((name) => name.trim())
    .filter(Boolean);
};

const toDetails = (track: FakeTrack): TrackDetails => ({
  id: track.id,
  title: track.name,
  version: '',
  fullTitle: track.name,
  artists: splitArtists(track.artist),
});

/**
 * In-memory Tidal implementation.
 *
 * It exists so the demo and the tests can run the **real** job runner and the
 * real UI without touching the network, credentials or Tidal's quota.
 */
export const createFakeTidalClient = (options: FakeTidalOptions = {}): TidalPort => {
  const {
    playlist = [],
    catalogue = [],
    latencyMs = 0,
    sleepImpl = defaultSleep,
    playlistId = 'demo-playlist',
    playlistTitle = 'Demo playlist',
  } = options;

  const tracks = new Map<string, FakeTrack>();
  for (const track of [...playlist, ...catalogue]) tracks.set(track.id, track);

  const searchable: FakeTrack[] = [];
  const seen = new Set<string>();
  for (const track of [...playlist, ...catalogue]) {
    if (!seen.has(track.id)) {
      seen.add(track.id);
      searchable.push(track);
    }
  }

  let positions: Array<{ itemId: string; trackId: string }> = playlist.map((track, index) => ({
    itemId: `fake-item-${index + 1}`,
    trackId: track.id,
  }));

  let itemCounter = positions.length;
  let requestCount = 0;

  const tick = async (): Promise<void> => {
    requestCount += 1;
    if (latencyMs > 0) await sleepImpl(latencyMs);
  };

  const getPlaylistItems = async (): Promise<PlaylistItem[]> => {
    await tick();
    return positions.map((position) => ({ id: position.trackId, itemId: position.itemId }));
  };

  return {
    getUserPlaylists: async (): Promise<PlaylistSummary[]> => {
      await tick();
      return [
        {
          id: playlistId,
          title: playlistTitle,
          privacy: 'PRIVATE',
          type: 'USER',
          lastModifiedAt: new Date().toISOString(),
          numberOfItems: positions.length,
        },
      ];
    },

    getPlaylistItems,

    getPlaylistTrackIds: async (): Promise<Set<string>> => {
      const items = await getPlaylistItems();
      return new Set(items.map((item) => item.id));
    },

    getTracks: async (trackIds: string[]): Promise<TrackDetails[]> => {
      await tick();
      const unique = [...new Set(trackIds.map(String))];
      return unique
        .map((id) => tracks.get(id))
        .filter((track): track is FakeTrack => Boolean(track))
        .map(toDetails);
    },

    searchTracks: async (
      query: string,
      searchOptions: { limit?: number } = {},
    ): Promise<TrackDetails[]> => {
      await tick();
      const limit = searchOptions.limit ?? 25;
      const needle = query.trim().toLowerCase();
      if (!needle) return [];
      return searchable
        .filter((track) => {
          const haystack = `${track.name} ${splitArtists(track.artist).join(' ')}`.toLowerCase();
          return haystack.includes(needle);
        })
        .slice(0, limit)
        .map(toDetails);
    },

    getTrackDetails: async (trackId: string): Promise<TrackDetails | null> => {
      await tick();
      const track = tracks.get(String(trackId));
      return track ? toDetails(track) : null;
    },

    removeFromPlaylist: async (
      _playlistId: string,
      items: PlaylistItem[],
    ): Promise<RemoveResult> => {
      await tick();
      let removed = 0;
      const remaining: typeof positions = [];

      for (const position of positions) {
        const target = items.find((item) =>
          item.itemId !== null ? item.itemId === position.itemId : item.id === position.trackId,
        );
        if (target) {
          removed += 1;
          // A null itemId can only remove one occurrence at a time.
          if (target.itemId === null) items = items.filter((item) => item !== target);
        } else {
          remaining.push(position);
        }
      }

      positions = remaining;
      return { removed };
    },

    addToPlaylist: async (_playlistId: string, trackIds: string[]): Promise<AddResult> => {
      await tick();
      const unique = [...new Set(trackIds.map(String))];
      for (const trackId of unique) {
        itemCounter += 1;
        positions.push({ itemId: `fake-item-${itemCounter}`, trackId });
      }
      return { added: unique.length, batches: chunkArray(unique, 20).length };
    },

    getRequestCount: () => requestCount,
  };
};
