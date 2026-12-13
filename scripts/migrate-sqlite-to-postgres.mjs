import { DatabaseSync } from 'node:sqlite';
import { createStorage } from '@tidal/core';

const dryRun = process.argv.includes('--dry-run');
const sqlitePath = process.env.SCROBBLE_DATABASE_NAME;
const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const asSsl = () => {
  const value = (process.env.DATABASE_SSL || '').trim().toLowerCase();
  if (value === 'require') return { rejectUnauthorized: false };
  if (value === 'verify-full' || value === 'true') return true;
  if (value === 'disable' || value === 'false') return false;
  return undefined;
};

const exists = (db, table) =>
  Boolean(
    db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?").get(table),
  );

const main = async () => {
  if (!sqlitePath) fail('SCROBBLE_DATABASE_NAME is not set. Point it at the SQLite file to copy.');
  if (!databaseUrl) fail('DATABASE_URL (or SUPABASE_DB_URL) is required for the target database.');

  const local = new DatabaseSync(sqlitePath);
  try {
    if (!exists(local, 'tracks')) {
      fail(`${sqlitePath} does not look like a tidal-scrobbler database (no tracks table).`);
    }

    const tracks = local
      .prepare('SELECT artist, album, name, date FROM tracks ORDER BY date')
      .all();
    const cursors = exists(local, 'cursors')
      ? local.prepare('SELECT source, epoch FROM cursors').all()
      : exists(local, 'meta')
        ? local
            .prepare(
              "SELECT replace(key, 'import_', '') AS source, value AS epoch FROM meta WHERE key LIKE 'import_%'",
            )
            .all()
        : [];
    const config = exists(local, 'config')
      ? local.prepare('SELECT key, value FROM config').all()
      : [];
    const secrets = exists(local, 'secrets')
      ? local.prepare('SELECT key, value FROM secrets').all()
      : [];
    const importItems = exists(local, 'import_items')
      ? local
          .prepare(
            'SELECT batch_id, line, status, tidal_id, candidates FROM import_items ORDER BY id',
          )
          .all()
      : [];

    console.log(`Source database: ${sqlitePath}`);
    console.log(`Tracks:          ${tracks.length}`);
    console.log(`Cursors:         ${cursors.length}`);
    console.log(`Config keys:     ${config.length}`);
    console.log(`Secrets:         ${secrets.length}`);
    console.log(`Import items:    ${importItems.length}`);
    console.log(`Dry run:         ${dryRun ? 'ON' : 'OFF'}\n`);

    if (dryRun) {
      console.log('DRY RUN: nothing was written to PostgreSQL.');
      return;
    }

    const target = createStorage({
      backend: 'postgres',
      databaseUrl,
      ssl: asSsl(),
    });

    try {
      await target.connect();
      await target.ensureSchema();

      const inserted = await target.upsertTracks(
        tracks.map((track) => ({
          artist: String(track.artist),
          album: String(track.album ?? ''),
          name: String(track.name),
          date: String(track.date),
        })),
      );

      for (const cursor of cursors) {
        await target.setImportCursor(String(cursor.source), Number(cursor.epoch));
      }

      for (const row of config) {
        await target.setConfig(String(row.key), String(row.value));
      }

      for (const row of secrets) {
        await target.setSecret(String(row.key), String(row.value));
      }

      const batches = new Map();
      for (const item of importItems) {
        const batchId = String(item.batch_id);
        if (!batches.has(batchId)) batches.set(batchId, []);
        batches.get(batchId).push({
          line: String(item.line),
          status: String(item.status),
          tidalId: item.tidal_id === null ? undefined : String(item.tidal_id),
          candidates: String(item.candidates ?? '[]'),
        });
      }
      for (const [batchId, items] of batches) {
        await target.clearImportBatch(batchId);
        await target.insertImportItems(batchId, items);
      }

      console.log(`Tracks written:  ${inserted} new (already-present rows were skipped).`);
      console.log(`Cursors written: ${cursors.length}`);
      console.log(`Config written:  ${config.length}`);
      console.log(
        `Secrets written: ${secrets.length} (same data/secret.key is required to read them).`,
      );
      console.log(`Batches written: ${batches.size}`);
      console.log('\nMigration complete. Set DB_BACKEND=postgres and DATABASE_URL, then restart.');
    } finally {
      await target.close();
    }
  } finally {
    local.close();
  }
};

main().catch((error) => {
  console.error('\nMigration failed:', error.message);
  process.exitCode = 1;
});
