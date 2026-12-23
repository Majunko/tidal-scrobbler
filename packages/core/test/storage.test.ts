import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildDemoDataset, createSqliteStorage, seedStorage } from '../src/index.js';
import type { Storage } from '../src/index.js';

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
});

afterEach(async () => {
  await storage.close();
});

describe('schema', () => {
  it('is idempotent', async () => {
    await expect(storage.ensureSchema()).resolves.toBeUndefined();
  });
});

describe('upsertTracks', () => {
  it('inserts new tracks and reports the count', async () => {
    const inserted = await storage.upsertTracks([
      { name: 'Strobe', artist: 'deadmau5' },
      { name: 'Grey', artist: 'Kölsch' },
    ]);
    expect(inserted).toBe(2);
  });

  it('is idempotent for identical rows', async () => {
    const track = { name: 'Strobe', artist: 'deadmau5' };
    expect(await storage.upsertTracks([track])).toBe(1);
    expect(await storage.upsertTracks([track])).toBe(0);
  });

  it('deduplicates across diacritics and case', async () => {
    expect(await storage.upsertTracks([{ name: 'Feles', artist: 'Uvall' }])).toBe(1);
    expect(await storage.upsertTracks([{ name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' }])).toBe(
      0,
    );
  });

  it('deduplicates across version-marker formatting', async () => {
    expect(await storage.upsertTracks([{ name: 'Strobe (Radio Edit)', artist: 'deadmau5' }])).toBe(
      1,
    );
    expect(await storage.upsertTracks([{ name: 'Strobe [Radio Edit]', artist: 'deadmau5' }])).toBe(
      0,
    );
  });

  it('keeps distinct mixes as distinct tracks', async () => {
    await storage.upsertTracks([{ name: 'Track (Original Mix)', artist: 'X' }]);
    expect(await storage.upsertTracks([{ name: 'Track (Extended Mix)', artist: 'X' }])).toBe(1);
  });

  it('accepts an empty batch', async () => {
    expect(await storage.upsertTracks([])).toBe(0);
  });

  it('fills album and date defaults', async () => {
    await storage.upsertTracks([{ name: 'X', artist: 'Y' }]);
    const latest = await storage.getLatestTrack();
    expect(latest).toMatchObject({ name: 'X', artist: 'Y', album: '' });
    expect(latest?.date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('queries', () => {
  it('returns stored tracks', async () => {
    await storage.upsertTracks([{ name: 'Strobe', artist: 'deadmau5' }]);
    expect(await storage.getTracks()).toEqual([{ name: 'Strobe', artist: 'deadmau5' }]);
  });

  it('returns the most recent track by date', async () => {
    await storage.upsertTracks([
      { name: 'Old', artist: 'A', date: '2020-01-01T00:00:00.000Z' },
      { name: 'New', artist: 'A', date: '2026-01-01T00:00:00.000Z' },
      { name: 'Mid', artist: 'A', date: '2023-01-01T00:00:00.000Z' },
    ]);
    expect((await storage.getLatestTrack())?.name).toBe('New');
  });

  it('returns null when there are no tracks', async () => {
    expect(await storage.getLatestTrack()).toBeNull();
  });

  it('returns the full history with details, newest first', async () => {
    expect(await storage.getTrackHistory()).toEqual([]);

    await storage.upsertTracks([
      { name: 'Old', artist: 'A', album: 'First', date: '2020-01-01T00:00:00.000Z' },
      { name: 'New', artist: 'B', album: 'Second', date: '2026-01-01T00:00:00.000Z' },
      { name: 'Mid', artist: 'C', date: '2023-01-01T00:00:00.000Z' },
    ]);

    expect(await storage.getTrackHistory()).toEqual([
      { name: 'New', artist: 'B', album: 'Second', date: '2026-01-01T00:00:00.000Z' },
      { name: 'Mid', artist: 'C', album: '', date: '2023-01-01T00:00:00.000Z' },
      { name: 'Old', artist: 'A', album: 'First', date: '2020-01-01T00:00:00.000Z' },
    ]);
  });

  it('checks existence using normalized values', async () => {
    await storage.upsertTracks([{ name: 'Strobe', artist: 'deadmau5' }]);
    expect(await storage.trackExists('DEADMAU5', 'strobe')).toBe(true);
    expect(await storage.trackExists('deadmau5', 'other')).toBe(false);
  });
});

describe('import cursors', () => {
  it('returns null before the first import', async () => {
    expect(await storage.importCursor('listenbrainz')).toBeNull();
  });

  it('stores and updates a cursor', async () => {
    await storage.setImportCursor('listenbrainz', 1_700_000_000);
    expect(await storage.importCursor('listenbrainz')).toBe(1_700_000_000);

    await storage.setImportCursor('listenbrainz', 1_800_000_000);
    expect(await storage.importCursor('listenbrainz')).toBe(1_800_000_000);
  });

  it('keeps cursors independent per source', async () => {
    await storage.setImportCursor('lastfm', 100);
    await storage.setImportCursor('listenbrainz', 200);
    expect(await storage.importCursor('lastfm')).toBe(100);
    expect(await storage.importCursor('listenbrainz')).toBe(200);
  });

  it('floors fractional epochs', async () => {
    await storage.setImportCursor('lastfm', 100.9);
    expect(await storage.importCursor('lastfm')).toBe(100);
  });
});

describe('config', () => {
  it('returns null for a missing key', async () => {
    expect(await storage.getConfig('playlist_id')).toBeNull();
  });

  it('upserts values', async () => {
    await storage.setConfig('playlist_id', 'abc');
    expect(await storage.getConfig('playlist_id')).toBe('abc');

    await storage.setConfig('playlist_id', 'def');
    expect(await storage.getConfig('playlist_id')).toBe('def');
  });

  it('returns every key as an object', async () => {
    await storage.setConfig('a', '1');
    await storage.setConfig('b', '2');
    expect(await storage.getAllConfig()).toEqual({ a: '1', b: '2' });
  });
});

describe('secrets', () => {
  it('returns null for a missing secret', async () => {
    expect(await storage.getSecret('tidal_tokens')).toBeNull();
  });

  it('stores and overwrites a secret', async () => {
    await storage.setSecret('tidal_tokens', 'v1.a.b.c');
    expect(await storage.getSecret('tidal_tokens')).toBe('v1.a.b.c');

    await storage.setSecret('tidal_tokens', 'v1.d.e.f');
    expect(await storage.getSecret('tidal_tokens')).toBe('v1.d.e.f');
  });

  it('keeps secrets out of the config dump', async () => {
    await storage.setSecret('tidal_tokens', 'v1.a.b.c');
    await storage.setConfig('playlist_id', 'abc');
    expect(await storage.getAllConfig()).toEqual({ playlist_id: 'abc' });
  });

  it('deletes a secret', async () => {
    await storage.setSecret('oauth_state', 'x');
    await storage.deleteSecret('oauth_state');
    expect(await storage.getSecret('oauth_state')).toBeNull();
  });

  it('deleting a missing secret is a no-op', async () => {
    await expect(storage.deleteSecret('nope')).resolves.toBeUndefined();
  });
});

describe('import items', () => {
  it('inserts and lists items by status', async () => {
    const inserted = await storage.insertImportItems('batch-1', [
      { line: 'A - B', status: 'review', candidates: '[{"id":"1"}]' },
      { line: 'C - D', status: 'imported', tidalId: '42' },
      { line: 'E - F', status: 'notfound' },
    ]);

    expect(inserted).toBe(3);

    const review = await storage.getImportItems('review');
    expect(review).toHaveLength(1);
    expect(review[0]).toMatchObject({
      batchId: 'batch-1',
      line: 'A - B',
      status: 'review',
      tidalId: null,
      candidates: '[{"id":"1"}]',
    });

    expect(await storage.getImportItems()).toHaveLength(3);
  });

  it('counts items per status', async () => {
    await storage.insertImportItems('batch-1', [
      { line: 'A - B', status: 'review' },
      { line: 'C - D', status: 'review' },
      { line: 'E - F', status: 'notfound' },
    ]);

    expect(await storage.countImportItems('review')).toBe(2);
    expect(await storage.countImportItems('notfound')).toBe(1);
    expect(await storage.countImportItems('imported')).toBe(0);
  });

  it('updates status and keeps the tidal id when omitted', async () => {
    await storage.insertImportItems('batch-1', [{ line: 'A - B', status: 'review' }]);
    const [item] = await storage.getImportItems('review');
    expect(item).toBeDefined();

    await storage.updateImportItem(item!.id, { status: 'imported', tidalId: '99' });
    const [updated] = await storage.getImportItems('imported');
    expect(updated).toMatchObject({ status: 'imported', tidalId: '99' });

    await storage.updateImportItem(item!.id, { status: 'dismissed' });
    const [dismissed] = await storage.getImportItems('dismissed');
    expect(dismissed).toMatchObject({ status: 'dismissed', tidalId: '99' });
  });

  it('clears a batch', async () => {
    await storage.insertImportItems('batch-1', [{ line: 'A - B', status: 'review' }]);
    await storage.insertImportItems('batch-2', [{ line: 'C - D', status: 'review' }]);

    await storage.clearImportBatch('batch-1');

    expect(await storage.countImportItems('review')).toBe(1);
  });

  it('ignores an empty batch', async () => {
    expect(await storage.insertImportItems('batch-1', [])).toBe(0);
  });
});

describe('seedStorage', () => {
  it('seeds tracks, cursor, config and the demo review queue', async () => {
    const result = await seedStorage(storage, buildDemoDataset());

    expect(result).toMatchObject({ tracks: 300, inserted: 300, review: 12 });
    expect(await storage.countImportItems('review')).toBe(12);
  });

  it('does not duplicate review items when re-seeded', async () => {
    await seedStorage(storage, buildDemoDataset());
    await seedStorage(storage, buildDemoDataset());

    expect(await storage.countImportItems('review')).toBe(12);
  });
});

describe('connection handling', () => {
  it('throws when used before connect', async () => {
    const orphan = createSqliteStorage({ path: ':memory:' });
    await expect(orphan.getTracks()).rejects.toThrow(/not connected/);
  });

  it('is safe to close twice', async () => {
    const temporary = createSqliteStorage({ path: ':memory:' });
    await temporary.connect();
    await temporary.close();
    await expect(temporary.close()).resolves.toBeUndefined();
  });
});
