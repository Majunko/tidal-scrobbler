/** A playlist owned by the authenticated user. */
export interface PlaylistSummary {
  id: string;
  title: string;
  privacy: string;
  type: string;
  /** ISO 8601, or null when Tidal does not return it. */
  lastModifiedAt: string | null;
  /** Track count, or null when Tidal does not return it. */
  numberOfItems: number | null;
}

/**
 * A single position in a playlist.
 *
 * `itemId` identifies the position, not the track: the same track can appear
 * several times and each occurrence needs its own id to be removable.
 */
export interface PlaylistItem {
  id: string;
  itemId: string | null;
}

/** Normalized track metadata as returned by search and track lookup. */
export interface TrackDetails {
  id: string;
  title: string;
  version: string;
  fullTitle: string;
  artists: string[];
}

export interface RemoveResult {
  removed: number;
}

export interface AddResult {
  added: number;
  batches: number;
}

/** OAuth tokens for one Tidal user. */
export interface TidalTokens {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds, or null when the provider did not return `expires_in`. */
  expiresAt: number | null;
}

/**
 * Where tokens live. The CLI backs this with `.env`, the web app with an
 * encrypted SQLite row. Sync implementations are allowed.
 */
export interface TokenStore {
  get(): Promise<TidalTokens | null> | TidalTokens | null;
  save(tokens: TidalTokens): Promise<void> | void;
}

/** Paces requests against Tidal. */
export interface RateLimiter {
  acquire(): Promise<void>;
  /** Called after a 429 so the whole pool stops issuing tokens. */
  drain(): void;
}

/**
 * Everything the app needs from Tidal. Two implementations:
 * `createTidalClient` (real HTTP) and `createFakeTidalClient` (demo/tests).
 *
 * Chunking to Tidal's 20-id limit is a transport detail and is handled inside
 * each implementation, so callers pass whole arrays.
 */
export interface TidalPort {
  getUserPlaylists(): Promise<PlaylistSummary[]>;
  getPlaylistItems(playlistId: string): Promise<PlaylistItem[]>;
  getPlaylistTrackIds(playlistId: string): Promise<Set<string>>;
  /** Metadata for the given track ids (deduplicated). */
  getTracks(trackIds: string[]): Promise<TrackDetails[]>;
  searchTracks(query: string, options?: { limit?: number }): Promise<TrackDetails[]>;
  getTrackDetails(trackId: string): Promise<TrackDetails | null>;
  removeFromPlaylist(playlistId: string, items: PlaylistItem[]): Promise<RemoveResult>;
  addToPlaylist(playlistId: string, trackIds: string[]): Promise<AddResult>;
  /** Number of upstream requests made so far (for job stats). */
  getRequestCount(): number;
}
