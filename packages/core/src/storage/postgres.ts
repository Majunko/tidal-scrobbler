import pg from 'pg';
import type { Pool as PgPool } from 'pg';
import { normalize, titleNormalize } from '../matching/index.js';
import { POSTGRES_SCHEMA_STATEMENTS } from './schema.js';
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

export type PostgresSsl = boolean | { rejectUnauthorized?: boolean };

export interface PostgresStorageOptions {
  /** Postgres connection string (Supabase pooler URL or a self-hosted server). */
  connectionString: string;
  /** TLS override. When omitted, `pg` follows the connection string. */
  ssl?: PostgresSsl;
  /** Pool size. The web app is single-user, so a small pool is enough. */
  maxConnections?: number;
}

// 500 rows x 7 params stays well below Postgres' 65535 parameter limit.
const INSERT_CHUNK = 500;

const asIso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

/**
 * Storage backed by PostgreSQL.
 *
 * Works for a self-hosted Postgres and for Supabase: both expose a normal
 * connection string. Using the SQL protocol (instead of PostgREST) lets the
 * adapter create its own schema and keeps the same behaviour as SQLite.
 */
const EXPLICIT_SSL_MODE = /[?&](?:sslmode|ssl)=/i;

/**
 * TLS is the default when neither the connection string nor the caller picked
 * a mode: without this, `pg` connects in plaintext unless the URL carries
 * `sslmode` or `DATABASE_SSL` is set. `DATABASE_SSL=disable` (or
 * `sslmode=disable`) remains the explicit opt-out for local servers.
 */
export const resolvePostgresSsl = (
  connectionString: string,
  ssl: PostgresSsl | undefined,
): PostgresSsl | undefined => {
  if (ssl !== undefined) return ssl;
  return EXPLICIT_SSL_MODE.test(connectionString) ? undefined : { rejectUnauthorized: true };
};

export const createPostgresStorage = ({
  connectionString,
  ssl,
  maxConnections = 10,
}: PostgresStorageOptions): Storage => {
  let pool: PgPool | null = null;

  const handle = (): PgPool => {
    if (!pool) throw new Error('storage not connected: call connect() first');
    return pool;
  };

  const connect = async (): Promise<void> => {
    if (pool) return;
    const next = new pg.Pool({
      connectionString,
      ssl: resolvePostgresSsl(connectionString, ssl),
      max: maxConnections,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    });
    pool = next;
    if (typeof next.on === 'function') {
      // A pool error on an idle client must not take the process down.
      next.on('error', (error: Error) => {
        console.error('Postgres pool error:', error.message);
      });
    }
    try {
      await next.query('SELECT 1');
    } catch (error) {
      await next.end().catch(() => {});
      pool = null;
      throw error;
    }
  };

  const ensureSchema = async (): Promise<void> => {
    const client = await handle().connect();
    try {
      await client.query('BEGIN');
      for (const statement of POSTGRES_SCHEMA_STATEMENTS) await client.query(statement);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  const upsertTracks = async (tracks: TrackRow[]): Promise<number> => {
    if (!tracks.length) return 0;
    const now = new Date().toISOString();
    let inserted = 0;

    for (let start = 0; start < tracks.length; start += INSERT_CHUNK) {
      const chunk = tracks.slice(start, start + INSERT_CHUNK);
      const params: unknown[] = [];
      const values: string[] = [];

      for (const track of chunk) {
        const base = params.length;
        params.push(
          track.name,
          track.artist,
          track.album ?? '',
          track.date ?? now,
          normalize(track.artist),
          titleNormalize(track.name),
        );
        values.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}::timestamptz, $${base + 5}, $${base + 6})`,
        );
      }

      const result = await handle().query(
        `INSERT INTO tracks
           (name, artist, album, date, artist_normalized, name_normalized)
         VALUES ${values.join(', ')}
         ON CONFLICT (artist_normalized, name_normalized) DO NOTHING
         RETURNING 1`,
        params,
      );
      inserted += result.rowCount ?? 0;
    }

    return inserted;
  };

  const getTracks = async (): Promise<StoredTrack[]> => {
    const result = await handle().query('SELECT name, artist FROM tracks');
    return result.rows as unknown as StoredTrack[];
  };

  const getLatestTrack = async (): Promise<LatestTrack | null> => {
    const result = await handle().query(
      'SELECT artist, album, name, date FROM tracks ORDER BY date DESC LIMIT 1',
    );
    const row = result.rows[0] as
      | { artist: string; album: string; name: string; date: unknown }
      | undefined;
    if (!row) return null;
    return {
      artist: row.artist,
      album: row.album,
      name: row.name,
      date: asIso(row.date),
    };
  };

  const getTrackHistory = async (): Promise<TrackHistoryRow[]> => {
    const result = await handle().query(
      'SELECT artist, album, name, date FROM tracks ORDER BY date DESC, id DESC',
    );
    return (result.rows as Array<Record<string, unknown>>).map((row) => ({
      artist: String(row.artist),
      album: String(row.album),
      name: String(row.name),
      date: asIso(row.date),
    }));
  };

  const trackExists = async (artist: string, name: string): Promise<boolean> => {
    const result = await handle().query(
      'SELECT 1 FROM tracks WHERE artist_normalized = $1 AND name_normalized = $2 LIMIT 1',
      [normalize(artist), titleNormalize(name)],
    );
    return result.rowCount !== null && result.rowCount > 0;
  };

  const importCursor = async (source: string): Promise<number | null> => {
    const result = await handle().query('SELECT epoch FROM cursors WHERE source = $1', [source]);
    if (!result.rows[0]) return null;
    return Number((result.rows[0] as { epoch: string | number }).epoch);
  };

  const setImportCursor = async (source: string, epochSeconds: number): Promise<void> => {
    await handle().query(
      `INSERT INTO cursors (source, epoch) VALUES ($1, $2)
       ON CONFLICT (source) DO UPDATE SET epoch = excluded.epoch`,
      [source, Math.floor(epochSeconds)],
    );
  };

  const getConfig = async (key: string): Promise<string | null> => {
    const result = await handle().query('SELECT value FROM config WHERE key = $1', [key]);
    if (!result.rows[0]) return null;
    return String((result.rows[0] as { value: string }).value);
  };

  const setConfig = async (key: string, value: string): Promise<void> => {
    await handle().query(
      `INSERT INTO config (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  };

  const getAllConfig = async (): Promise<Record<string, string>> => {
    const result = await handle().query('SELECT key, value FROM config');
    const rows = result.rows as unknown as { key: string; value: string }[];
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  };

  const getSecret = async (key: string): Promise<string | null> => {
    const result = await handle().query('SELECT value FROM secrets WHERE key = $1', [key]);
    if (!result.rows[0]) return null;
    return String((result.rows[0] as { value: string }).value);
  };

  const setSecret = async (key: string, value: string): Promise<void> => {
    await handle().query(
      `INSERT INTO secrets (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value],
    );
  };

  const deleteSecret = async (key: string): Promise<void> => {
    await handle().query('DELETE FROM secrets WHERE key = $1', [key]);
  };

  const insertImportItems = async (batchId: string, items: NewImportItem[]): Promise<number> => {
    if (!items.length) return 0;
    const now = new Date().toISOString();
    let inserted = 0;

    for (let start = 0; start < items.length; start += INSERT_CHUNK) {
      const chunk = items.slice(start, start + INSERT_CHUNK);
      const params: unknown[] = [];
      const values: string[] = [];

      for (const item of chunk) {
        const base = params.length;
        params.push(
          batchId,
          item.line,
          item.status,
          item.tidalId ?? null,
          item.candidates ?? '[]',
          now,
          now,
        );
        values.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}::timestamptz, $${base + 7}::timestamptz)`,
        );
      }

      const result = await handle().query(
        `INSERT INTO import_items
           (batch_id, line, status, tidal_id, candidates, created_at, updated_at)
         VALUES ${values.join(', ')}
         RETURNING 1`,
        params,
      );
      inserted += result.rowCount ?? 0;
    }

    return inserted;
  };

  const mapImportItem = (row: Record<string, unknown>): ImportItemRow => ({
    id: Number(row.id),
    batchId: String(row.batch_id),
    line: String(row.line),
    status: String(row.status) as ImportItemStatus,
    tidalId: row.tidal_id === null || row.tidal_id === undefined ? null : String(row.tidal_id),
    candidates: String(row.candidates),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  });

  const getImportItems = async (status?: ImportItemStatus): Promise<ImportItemRow[]> => {
    const result = status
      ? await handle().query(
          `SELECT id, batch_id, line, status, tidal_id, candidates, created_at, updated_at
           FROM import_items WHERE status = $1 ORDER BY id`,
          [status],
        )
      : await handle().query(
          `SELECT id, batch_id, line, status, tidal_id, candidates, created_at, updated_at
           FROM import_items ORDER BY id`,
        );
    return (result.rows as unknown as Record<string, unknown>[]).map(mapImportItem);
  };

  const countImportItems = async (status: ImportItemStatus): Promise<number> => {
    const result = await handle().query(
      'SELECT COUNT(*)::int AS total FROM import_items WHERE status = $1',
      [status],
    );
    return Number((result.rows[0] as { total: number }).total);
  };

  const updateImportItem = async (
    id: number,
    patch: { status: ImportItemStatus; tidalId?: string | null },
  ): Promise<void> => {
    await handle().query(
      `UPDATE import_items
       SET status = $1, tidal_id = COALESCE($2, tidal_id), updated_at = now()
       WHERE id = $3`,
      [patch.status, patch.tidalId ?? null, id],
    );
  };

  const clearImportBatch = async (batchId: string): Promise<void> => {
    await handle().query('DELETE FROM import_items WHERE batch_id = $1', [batchId]);
  };

  const close = async (): Promise<void> => {
    if (!pool) return;
    const current = pool;
    pool = null;
    await current.end();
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
