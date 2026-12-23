import { DatabaseSync } from 'node:sqlite';
import { normalize, titleNormalize } from '../matching/index.js';
import { SCHEMA_STATEMENTS } from './schema.js';
import type {
  ImportItemRow,
  ImportItemStatus,
  LatestTrack,
  NewImportItem,
  Storage,
  StoredTrack,
  TrackHistoryRow,
  TrackRow,
} from './types.js';

export interface SqliteStorageOptions {
  /** Database file path, or ':memory:' in tests. */
  path: string;
}

const INSERT_TRACK_SQL = `INSERT INTO tracks
    (name, artist, album, date, name_normalized, artist_normalized)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT (artist_normalized, name_normalized) DO NOTHING`;

/**
 * SQLite storage backed by Node's built-in `node:sqlite` (no native deps).
 *
 * Single writer, single process: the web app and the CLI both use this on a
 * local file. WAL is enabled for file databases so a long-running job does not
 * block reads from the UI.
 */
export const createSqliteStorage = ({ path }: SqliteStorageOptions): Storage => {
  let db: DatabaseSync | null = null;

  const handle = (): DatabaseSync => {
    if (!db) throw new Error('storage not connected: call connect() first');
    return db;
  };

  const connect = async (): Promise<void> => {
    if (db) return;
    const database = new DatabaseSync(path);
    if (path !== ':memory:') {
      database.exec('PRAGMA journal_mode = WAL');
      database.exec('PRAGMA synchronous = NORMAL');
    }
    database.exec('PRAGMA busy_timeout = 5000');
    db = database;
  };

  const ensureSchema = async (): Promise<void> => {
    const database = handle();
    for (const statement of SCHEMA_STATEMENTS) database.exec(statement);
  };

  const upsertTracks = async (tracks: TrackRow[]): Promise<number> => {
    if (!tracks.length) return 0;
    const database = handle();
    const statement = database.prepare(INSERT_TRACK_SQL);
    const now = new Date().toISOString();
    let inserted = 0;

    database.exec('BEGIN');
    try {
      for (const track of tracks) {
        const result = statement.run(
          track.name,
          track.artist,
          track.album ?? '',
          track.date ?? now,
          titleNormalize(track.name),
          normalize(track.artist),
        );
        inserted += Number(result.changes);
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    return inserted;
  };

  const getTracks = async (): Promise<StoredTrack[]> => {
    const rows = handle().prepare('SELECT name, artist FROM tracks').all();
    return rows as unknown as StoredTrack[];
  };

  const getLatestTrack = async (): Promise<LatestTrack | null> => {
    const row = handle()
      .prepare('SELECT artist, album, name, date FROM tracks ORDER BY date DESC LIMIT 1')
      .get();
    return (row as unknown as LatestTrack | undefined) ?? null;
  };

  const getTrackHistory = async (): Promise<TrackHistoryRow[]> => {
    const rows = handle()
      .prepare('SELECT artist, album, name, date FROM tracks ORDER BY date DESC, id DESC')
      .all() as unknown as TrackHistoryRow[];
    return rows.map((row) => ({
      artist: String(row.artist),
      album: String(row.album),
      name: String(row.name),
      date: String(row.date),
    }));
  };

  const trackExists = async (artist: string, name: string): Promise<boolean> => {
    const row = handle()
      .prepare(
        'SELECT 1 AS found FROM tracks WHERE artist_normalized = ? AND name_normalized = ? LIMIT 1',
      )
      .get(normalize(artist), titleNormalize(name));
    return row !== undefined;
  };

  const importCursor = async (source: string): Promise<number | null> => {
    const row = handle().prepare('SELECT epoch FROM cursors WHERE source = ?').get(source);
    if (!row) return null;
    return Number((row as { epoch: number | bigint }).epoch);
  };

  const setImportCursor = async (source: string, epochSeconds: number): Promise<void> => {
    handle()
      .prepare(
        `INSERT INTO cursors (source, epoch) VALUES (?, ?)
         ON CONFLICT (source) DO UPDATE SET epoch = excluded.epoch`,
      )
      .run(source, Math.floor(epochSeconds));
  };

  const getConfig = async (key: string): Promise<string | null> => {
    const row = handle().prepare('SELECT value FROM config WHERE key = ?').get(key);
    if (!row) return null;
    return String((row as { value: string }).value);
  };

  const setConfig = async (key: string, value: string): Promise<void> => {
    handle()
      .prepare(
        `INSERT INTO config (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  };

  const getAllConfig = async (): Promise<Record<string, string>> => {
    const rows = handle().prepare('SELECT key, value FROM config').all() as unknown as {
      key: string;
      value: string;
    }[];
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  };

  const getSecret = async (key: string): Promise<string | null> => {
    const row = handle().prepare('SELECT value FROM secrets WHERE key = ?').get(key);
    if (!row) return null;
    return String((row as { value: string }).value);
  };

  const setSecret = async (key: string, value: string): Promise<void> => {
    handle()
      .prepare(
        `INSERT INTO secrets (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, new Date().toISOString());
  };

  const deleteSecret = async (key: string): Promise<void> => {
    handle().prepare('DELETE FROM secrets WHERE key = ?').run(key);
  };

  const insertImportItems = async (batchId: string, items: NewImportItem[]): Promise<number> => {
    if (!items.length) return 0;
    const database = handle();
    const statement = database.prepare(
      `INSERT INTO import_items (batch_id, line, status, tidal_id, candidates, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const now = new Date().toISOString();
    let inserted = 0;

    database.exec('BEGIN');
    try {
      for (const item of items) {
        statement.run(
          batchId,
          item.line,
          item.status,
          item.tidalId ?? null,
          item.candidates ?? '[]',
          now,
          now,
        );
        inserted += 1;
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }

    return inserted;
  };

  const getImportItems = async (status?: ImportItemStatus): Promise<ImportItemRow[]> => {
    const database = handle();
    const rows = status
      ? database
          .prepare(
            `SELECT id, batch_id, line, status, tidal_id, candidates, created_at, updated_at
             FROM import_items WHERE status = ? ORDER BY id`,
          )
          .all(status)
      : database
          .prepare(
            `SELECT id, batch_id, line, status, tidal_id, candidates, created_at, updated_at
             FROM import_items ORDER BY id`,
          )
          .all();

    return (rows as unknown as Array<Record<string, unknown>>).map((row) => ({
      id: Number(row.id),
      batchId: String(row.batch_id),
      line: String(row.line),
      status: String(row.status) as ImportItemStatus,
      tidalId: row.tidal_id === null || row.tidal_id === undefined ? null : String(row.tidal_id),
      candidates: String(row.candidates),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
  };

  const countImportItems = async (status: ImportItemStatus): Promise<number> => {
    const row = handle()
      .prepare('SELECT COUNT(*) AS total FROM import_items WHERE status = ?')
      .get(status);
    return row ? Number((row as { total: number | bigint }).total) : 0;
  };

  const updateImportItem = async (
    id: number,
    patch: { status: ImportItemStatus; tidalId?: string | null },
  ): Promise<void> => {
    handle()
      .prepare(
        `UPDATE import_items SET status = ?, tidal_id = COALESCE(?, tidal_id), updated_at = ?
         WHERE id = ?`,
      )
      .run(patch.status, patch.tidalId ?? null, new Date().toISOString(), id);
  };

  const clearImportBatch = async (batchId: string): Promise<void> => {
    handle().prepare('DELETE FROM import_items WHERE batch_id = ?').run(batchId);
  };

  const close = async (): Promise<void> => {
    db?.close();
    db = null;
  };

  return {
    connect,
    close,
    ensureSchema,
    upsertTracks,
    getTracks,
    getLatestTrack,
    getTrackHistory,
    trackExists,
    importCursor,
    setImportCursor,
    getConfig,
    setConfig,
    getAllConfig,
    getSecret,
    setSecret,
    deleteSecret,
    insertImportItems,
    getImportItems,
    countImportItems,
    updateImportItem,
    clearImportBatch,
  };
};
