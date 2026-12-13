import { createPostgresStorage, type PostgresSsl } from './postgres.js';
import { createSqliteStorage } from './sqlite.js';
import type { Storage } from './types.js';

export type StorageBackend = 'sqlite' | 'postgres';

export interface StorageOptions {
  /** `DB_BACKEND`: sqlite (default), postgres or the supabase alias. */
  backend?: string;
  /** SQLite file path, or ':memory:'. */
  sqlitePath?: string;
  /** Postgres connection string (DATABASE_URL or SUPABASE_DB_URL). */
  databaseUrl?: string | null;
  /** TLS override for Postgres. */
  ssl?: PostgresSsl;
  maxConnections?: number;
}

/**
 * Normalize the configured backend name.
 *
 * `supabase` is an alias for `postgres`: Supabase exposes a normal Postgres
 * connection string, so the same adapter works for both. The legacy CLI keeps
 * its own PostgREST adapter because it uses a separate database.
 */
export const normalizeStorageBackend = (value?: string): StorageBackend => {
  const backend = (value ?? '').trim().toLowerCase() || 'sqlite';
  if (backend === 'sqlite') return 'sqlite';
  if (backend === 'postgres' || backend === 'postgresql' || backend === 'supabase') {
    return 'postgres';
  }
  throw new Error(`Unknown DB_BACKEND '${backend}'. Use 'sqlite', 'postgres' or 'supabase'.`);
};

/** Build the storage backend selected by the environment/bootstrap config. */
export const createStorage = (options: StorageOptions = {}): Storage => {
  const backend = normalizeStorageBackend(options.backend);

  if (backend === 'sqlite') {
    return createSqliteStorage({ path: options.sqlitePath ?? 'scrobbles.db' });
  }

  if (!options.databaseUrl) {
    throw new Error(
      'DATABASE_URL (or SUPABASE_DB_URL) is required when DB_BACKEND is postgres or supabase.',
    );
  }

  return createPostgresStorage({
    connectionString: options.databaseUrl,
    ssl: options.ssl,
    maxConnections: options.maxConnections,
  });
};
