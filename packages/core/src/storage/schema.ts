/**
 * SQLite schema for a single-user install.
 *
 * `tracks` keeps one row per normalized artist+title: re-importing the same
 * history is a no-op. The unique index is what makes `ON CONFLICT DO NOTHING`
 * work, so it is created together with the table.
 */
export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS tracks (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     artist TEXT NOT NULL,
     album TEXT NOT NULL DEFAULT '',
     name TEXT NOT NULL,
     date TEXT NOT NULL,
     artist_normalized TEXT NOT NULL,
     name_normalized TEXT NOT NULL
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_tracks_normalized
     ON tracks (artist_normalized, name_normalized)`,
  `CREATE INDEX IF NOT EXISTS idx_tracks_date ON tracks (date DESC)`,
  `CREATE TABLE IF NOT EXISTS cursors (
     source TEXT PRIMARY KEY,
     epoch INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS config (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS secrets (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
];
