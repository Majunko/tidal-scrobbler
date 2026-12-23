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
  `CREATE TABLE IF NOT EXISTS import_items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     batch_id TEXT NOT NULL,
     line TEXT NOT NULL,
     status TEXT NOT NULL,
     tidal_id TEXT,
     candidates TEXT NOT NULL DEFAULT '[]',
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_import_items_status ON import_items (status, id)`,
];

/**
 * PostgreSQL schema for the shared web + CLI database.
 *
 * The tables are identical to the SQLite ones, with Postgres types:
 * `timestamptz` for dates, `bigserial` ids and a unique index on the
 * normalized artist/title pair. The DDL is idempotent, so `ensureSchema()` can
 * run on every boot.
 */
export const POSTGRES_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS tracks (
     id bigserial PRIMARY KEY,
     artist text NOT NULL,
     album text NOT NULL DEFAULT '',
     name text NOT NULL,
     date timestamptz NOT NULL,
     artist_normalized text NOT NULL,
     name_normalized text NOT NULL,
     UNIQUE (artist_normalized, name_normalized)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_tracks_date ON tracks (date DESC)`,
  `CREATE TABLE IF NOT EXISTS cursors (
     source text PRIMARY KEY,
     epoch bigint NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS config (
     key text PRIMARY KEY,
     value text NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS secrets (
     key text PRIMARY KEY,
     value text NOT NULL,
     updated_at timestamptz NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS import_items (
     id bigserial PRIMARY KEY,
     batch_id text NOT NULL,
     line text NOT NULL,
     status text NOT NULL,
     tidal_id text,
     candidates text NOT NULL DEFAULT '[]',
     created_at timestamptz NOT NULL,
     updated_at timestamptz NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_import_items_status ON import_items (status, id)`,
  // Defense in depth for hosted Postgres (Supabase/PostgREST): tables owned by
  // the app role get RLS enabled (the owner still bypasses it, other roles do
  // not) and PUBLIC/anon/authenticated/service_role lose table and sequence
  // privileges. Guarded so a non-owner role or a plain self-hosted server
  // keeps working.
  `DO $$
   DECLARE
     schema_name text := current_schema();
     tbl text;
     seq text;
     role_name text;
   BEGIN
     FOREACH tbl IN ARRAY ARRAY['tracks', 'cursors', 'config', 'secrets', 'import_items']::text[] LOOP
       IF EXISTS (
         SELECT 1
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = schema_name
           AND c.relname = tbl
           AND c.relkind = 'r'
           AND pg_get_userbyid(c.relowner) = current_user
       ) THEN
         EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', schema_name, tbl);
         EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC', schema_name, tbl);
         FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']::text[] LOOP
           IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
             EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM %I', schema_name, tbl, role_name);
           END IF;
         END LOOP;
       END IF;
     END LOOP;

     FOREACH seq IN ARRAY ARRAY['tracks_id_seq', 'import_items_id_seq']::text[] LOOP
       IF EXISTS (
         SELECT 1
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = schema_name
           AND c.relname = seq
           AND c.relkind = 'S'
           AND pg_get_userbyid(c.relowner) = current_user
       ) THEN
         EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC', schema_name, seq);
         FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']::text[] LOOP
           IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
             EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM %I', schema_name, seq, role_name);
           END IF;
         END LOOP;
       END IF;
     END LOOP;
   END $$`,
];
