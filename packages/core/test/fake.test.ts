import { describe, expect, it } from 'vitest';
import { createDemoTidalClient, createFakeTidalClient } from '../src/tidal/index.js';
import type { TidalPort } from '../src/tidal/index.js';

const buildClient = (): TidalPort =>
  createFakeTidalClient({
    playlist: [
      { id: 't1', name: 'Strobe', artist: 'deadmau5' },
      { id: 't1', name: 'Strobe', artist: 'deadmau5' },
      { id: 't2', name: 'Grey', artist: 'Kölsch' },
    ],
    catalogue: [
      { id: 't3', name: 'Innerbloom', artist: 'RÜFÜS DU SOL' },
      { id: 't4', name: 'Adagio for Strings', artist: 'Tiësto' },
    ],
  });

describe('createFakeTidalClient', () => {
  it('lists playlist positions with distinct item ids', async () => {
    const items = await buildClient().getPlaylistItems('p');
    expect(items.map((item) => item.id)).toEqual(['t1', 't1', 't2']);
    expect(new Set(items.map((item) => item.itemId)).size).toBe(3);
  });

  it('returns the playlist track ids', async () => {
    const ids = await buildClient().getPlaylistTrackIds('p');
    expect([...ids].sort()).toEqual(['t1', 't2']);
  });

  it('looks up metadata and deduplicates', async () => {
    const tracks = await buildClient().getTracks(['t1', 't3', 't3']);
    expect(tracks.map((track) => track.id).sort()).toEqual(['t1', 't3']);
    expect(tracks.find((track) => track.id === 't3')?.artists).toEqual(['RÜFÜS DU SOL']);
  });

  it('searches by title and by artist, case-insensitively', async () => {
    const client = buildClient();
    expect((await client.searchTracks('grey')).map((track) => track.id)).toEqual(['t2']);
    expect((await client.searchTracks('kölsch')).map((track) => track.id)).toEqual(['t2']);
    expect(await client.searchTracks('')).toEqual([]);
  });

  it('respects the search limit', async () => {
    const client = buildClient();
    expect(await client.searchTracks('i', { limit: 1 })).toHaveLength(1);
  });

  it('returns null for unknown tracks', async () => {
    expect(await buildClient().getTrackDetails('nope')).toBeNull();
  });

  it('removes a single position by item id', async () => {
    const client = buildClient();
    const [first] = await client.getPlaylistItems('p');
    const result = await client.removeFromPlaylist('p', [first!]);

    expect(result.removed).toBe(1);
    expect((await client.getPlaylistItems('p')).map((item) => item.id)).toEqual(['t1', 't2']);
  });

  it('removes only one occurrence when itemId is null', async () => {
    const client = buildClient();
    const result = await client.removeFromPlaylist('p', [{ id: 't1', itemId: null }]);

    expect(result.removed).toBe(1);
    expect((await client.getPlaylistItems('p')).map((item) => item.id)).toEqual(['t1', 't2']);
  });

  it('adds tracks and deduplicates within a batch', async () => {
    const client = buildClient();
    const result = await client.addToPlaylist('p', ['t3', 't3', 't4']);

    expect(result.added).toBe(2);
    const ids = [...(await client.getPlaylistTrackIds('p'))].sort();
    expect(ids).toEqual(['t1', 't2', 't3', 't4']);
  });

  it('counts requests', async () => {
    const client = buildClient();
    await client.getPlaylistItems('p');
    await client.getPlaylistItems('p');
    expect(client.getRequestCount()).toBe(2);
  });

  it('exposes a single demo playlist', async () => {
    const playlists = await buildClient().getUserPlaylists();
    expect(playlists).toHaveLength(1);
    expect(playlists[0]?.id).toBe('demo-playlist');
    expect(playlists[0]?.numberOfItems).toBe(3);
    expect(playlists[0]?.lastModifiedAt).toEqual(expect.any(String));
  });
});

describe('createDemoTidalClient', () => {
  it('serves the 120-item demo playlist', async () => {
    const client = createDemoTidalClient({ latencyMs: 0 });
    expect(await client.getPlaylistItems('demo-playlist')).toHaveLength(120);
  });

  it('makes the demo catalogue searchable', async () => {
    const client = createDemoTidalClient({ latencyMs: 0 });
    const results = await client.searchTracks('Grey');
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((track) => track.fullTitle.toLowerCase().includes('grey'))).toBe(true);
  });

  it('uses the demo playlist title', async () => {
    const client = createDemoTidalClient({ latencyMs: 0 });
    const [playlist] = await client.getUserPlaylists();
    expect(playlist?.title).toBe('Demo — Techno 2026');
  });
});
