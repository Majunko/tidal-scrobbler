import pg from 'pg';
import type { Client as PgClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPostgresStorage } from '../src/index.js';
import type { Storage } from '../src/index.js';

const { Client } = pg;

const connectionString = process.env.TEST_DATABASE_URL;
const suite = connectionString ? describe : describe.skip;

/**
 * Contract checks against a real Postgres. Opt-in:
 *   TEST_DATABASE_URL=postgresql://... pnpm test
 * The schema is created by the adapter; every test truncates the tables.
 */
suite('postgres storage', () => {
  let storage: Storage;
  let client: PgClient;

  beforeAll(async () => {
    storage = createPostgresStorage({ connectionString: connectionString! });
    await storage.connect();
    await storage.ensureSchema();
    client = new Client({ connectionString: connectionString! });
    await client.connect();
  });

  beforeEach(async () => {
    await client.query('TRUNCATE tracks, cursors, config, secrets, import_items RESTART IDENTITY');
  });

  afterAll(async () => {
    await storage.close();
    await client.end();
  });

  it('is idempotent for the schema', async () => {
    await expect(storage.ensureSchema()).resolves.toBeUndefined();
  });

  it('enables row level security on the app tables it owns', async () => {
    const result = await client.query(
      `SELECT c.relname, c.relrowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema()
         AND c.relname IN ('tracks', 'cursors', 'config', 'secrets', 'import_items')
         AND pg_get_userbyid(c.relowner) = current_user`,
    );
    expect(result.rows).toHaveLength(5);
    for (const row of result.rows as Array<{ relrowsecurity: boolean }>) {
      expect(row.relrowsecurity).toBe(true);
    }
  });

  it('inserts tracks and deduplicates by normalized pair', async () => {
    expect(
      await storage.upsertTracks([
        { name: 'Strobe', artist: 'deadmau5' },
        { name: 'Grey', artist: 'Kölsch' },
      ]),
    ).toBe(2);

    expect(await storage.upsertTracks([{ name: 'Strobe', artist: 'DEADMAU5' }])).toBe(0);
    expect(await storage.upsertTracks([{ name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' }])).toBe(
      1,
    );
    expect(await storage.upsertTracks([{ name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' }])).toBe(
      0,
    );
  });

  it('returns the newest track with an ISO date', async () => {
    await storage.upsertTracks([
      { name: 'Old', artist: 'A', date: '2020-01-01T00:00:00.000Z' },
      { name: 'New', artist: 'A', date: '2026-01-01T00:00:00.000Z' },
    ]);
    const latest = await storage.getLatestTrack();
    expect(latest?.name).toBe('New');
    expect(latest?.date).toBe('2026-01-01T00:00:00.000Z');
    expect(await storage.trackExists('A', 'new')).toBe(true);
    expect(await storage.getTracks()).toHaveLength(2);
  });

  it('stores and floors import cursors', async () => {
    expect(await storage.importCursor('lastfm')).toBeNull();
    await storage.setImportCursor('lastfm', 100.9);
    expect(await storage.importCursor('lastfm')).toBe(100);
    await storage.setImportCursor('lastfm', 200);
    expect(await storage.importCursor('lastfm')).toBe(200);
  });

  it('stores config and secrets separately', async () => {
    await storage.setConfig('playlist_id', 'abc');
    await storage.setConfig('playlist_id', 'def');
    await storage.setSecret('tidal_tokens', 'v1.a.b.c');
    expect(await storage.getAllConfig()).toEqual({ playlist_id: 'def' });
    expect(await storage.getSecret('tidal_tokens')).toBe('v1.a.b.c');
    await storage.deleteSecret('tidal_tokens');
    expect(await storage.getSecret('tidal_tokens')).toBeNull();
  });

  it('inserts, updates and clears import items', async () => {
    expect(
      await storage.insertImportItems('batch-1', [
        { line: 'A - B', status: 'review', candidates: '[{"id":"1"}]' },
        { line: 'C - D', status: 'imported', tidalId: '42' },
      ]),
    ).toBe(2);

    const review = await storage.getImportItems('review');
    expect(review).toHaveLength(1);
    expect(review[0]).toMatchObject({ batchId: 'batch-1', line: 'A - B', tidalId: null });
    expect(await storage.countImportItems('imported')).toBe(1);

    await storage.updateImportItem(review[0]!.id, { status: 'imported', tidalId: '99' });
    const imported = await storage.getImportItems('imported');
    expect(imported.find((item) => item.id === review[0]!.id)?.tidalId).toBe('99');

    await storage.clearImportBatch('batch-1');
    expect(await storage.getImportItems()).toHaveLength(0);
  });

  it('accepts empty batches', async () => {
    expect(await storage.upsertTracks([])).toBe(0);
    expect(await storage.insertImportItems('empty', [])).toBe(0);
  });
});
