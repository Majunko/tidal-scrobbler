import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HISTORY_UPDATED_AT_KEY, createSqliteStorage, type Storage } from '@tidal/core';

const state = vi.hoisted(() => ({ storage: null as Storage | null }));

vi.mock('../src/lib/server/config', () => ({
  loadWebConfig: () => ({ demoMode: true }),
}));
vi.mock('../src/lib/server/database', () => ({
  getDemoContext: async () => ({ storage: state.storage }),
  getLiveStorage: async () => state.storage,
}));

import { GET } from '../src/routes/api/tracks/+server';

const callGet = (ifNoneMatch?: string) =>
  GET({
    request: new Request('http://localhost/api/tracks', {
      headers: ifNoneMatch ? { 'if-none-match': ifNoneMatch } : {},
    }),
  } as Parameters<typeof GET>[0]);

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
  state.storage = storage;
});

afterEach(async () => {
  state.storage = null;
  await storage.close();
});

describe('GET /api/tracks', () => {
  it('returns every track with its details, newest first', async () => {
    await storage.upsertTracks([
      { name: 'Old', artist: 'A', album: 'First', date: '2020-01-01T00:00:00.000Z' },
      { name: 'New', artist: 'B', album: 'Second', date: '2026-01-01T00:00:00.000Z' },
    ]);

    const response = await callGet();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-cache');

    const payload = (await response.json()) as {
      version: string;
      updatedAt: string | null;
      tracks: Array<{ name: string; artist: string; album: string; date: string }>;
    };
    expect(payload.version).toBe('2:2026-01-01T00:00:00.000Z');
    expect(payload.updatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(payload.tracks).toEqual([
      { name: 'New', artist: 'B', album: 'Second', date: '2026-01-01T00:00:00.000Z' },
      { name: 'Old', artist: 'A', album: 'First', date: '2020-01-01T00:00:00.000Z' },
    ]);
  });

  it('revalidates with ETag and answers 304 when nothing changed', async () => {
    await storage.upsertTracks([
      { name: 'Grey', artist: 'Kölsch', album: '1977', date: '2026-01-01T00:00:00.000Z' },
    ]);

    const first = await callGet();
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();

    const second = await callGet(etag!);
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');

    await storage.upsertTracks([
      { name: 'Fresh', artist: 'X', album: '', date: '2026-02-01T00:00:00.000Z' },
    ]);
    const third = await callGet(etag!);
    expect(third.status).toBe(200);
    expect(third.headers.get('etag')).not.toBe(etag);
  });

  it('returns an empty history for a fresh install', async () => {
    const response = await callGet();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ version: '0:', updatedAt: null, tracks: [] });
  });

  it('reports the recorded history update timestamp over the newest date', async () => {
    await storage.upsertTracks([
      { name: 'Old', artist: 'A', album: '', date: '2020-01-01T00:00:00.000Z' },
    ]);
    await storage.setConfig(HISTORY_UPDATED_AT_KEY, '2026-12-23T15:00:00.000Z');

    const response = await callGet();
    const payload = (await response.json()) as { updatedAt: string | null };

    expect(payload.updatedAt).toBe('2026-12-23T15:00:00.000Z');
  });
});
