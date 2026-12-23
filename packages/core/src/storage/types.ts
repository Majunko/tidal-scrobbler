/** A track row as stored in the listening-history table. */
export interface TrackRow {
  artist: string;
  name: string;
  album?: string | null;
  date?: string | null;
}

/** The two fields needed for matching (kept small on purpose). */
export interface StoredTrack {
  name: string;
  artist: string;
}

/** Most recent stored track, used for "last scrobble" summaries. */
export interface LatestTrack {
  artist: string;
  album: string;
  name: string;
  date: string;
}

/** A stored track with every detail kept in the history table. */
export interface TrackHistoryRow {
  artist: string;
  album: string;
  name: string;
  date: string;
}

/**
 * Storage contract shared by the CLI and the web app.
 *
 * Implementations are async so a hosted Postgres backend can be added later
 * without touching callers.
 */
export interface Storage {
  connect(): Promise<void>;
  close(): Promise<void>;
  ensureSchema(): Promise<void>;

  /** Insert tracks, ignoring ones already present (normalized artist + title). */
  upsertTracks(tracks: TrackRow[]): Promise<number>;
  getTracks(): Promise<StoredTrack[]>;
  getLatestTrack(): Promise<LatestTrack | null>;
  /** Every stored track with album and date, newest listen first. */
  getTrackHistory(): Promise<TrackHistoryRow[]>;
  trackExists(artist: string, name: string): Promise<boolean>;

  /** Last imported timestamp (Unix seconds) for a source, or null. */
  importCursor(source: string): Promise<number | null>;
  setImportCursor(source: string, epochSeconds: number): Promise<void>;

  getConfig(key: string): Promise<string | null>;
  setConfig(key: string, value: string): Promise<void>;
  getAllConfig(): Promise<Record<string, string>>;

  /** Encrypted values (tokens, API keys). Stored separately from config. */
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string): Promise<void>;
  deleteSecret(key: string): Promise<void>;

  /** Import batches and their review queue. */
  insertImportItems(batchId: string, items: NewImportItem[]): Promise<number>;
  getImportItems(status?: ImportItemStatus): Promise<ImportItemRow[]>;
  countImportItems(status: ImportItemStatus): Promise<number>;
  updateImportItem(
    id: number,
    patch: { status: ImportItemStatus; tidalId?: string | null },
  ): Promise<void>;
  clearImportBatch(batchId: string): Promise<void>;
}

export type ImportItemStatus = 'imported' | 'review' | 'notfound' | 'dismissed';

export interface ImportItemRow {
  id: number;
  batchId: string;
  line: string;
  status: ImportItemStatus;
  tidalId: string | null;
  /** JSON array of scored candidates. */
  candidates: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewImportItem {
  line: string;
  status: ImportItemStatus;
  tidalId?: string | null;
  /** JSON array of scored candidates. */
  candidates?: string;
}
