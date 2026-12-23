import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildHistoryIndex,
  clearHistoryCache,
  filterHistoryIndex,
  historyVersion,
  loadHistory,
  readHistoryRefreshedAt,
  sortHistoryTracks,
  type HistoryTrack,
} from '../src/lib/history';

const tracks: HistoryTrack[] = [
  { name: 'Grey', artist: 'Kölsch', album: '1977', date: '2026-01-03T00:00:00.000Z' },
  { name: 'Säurebad', artist: 'Deat Marotta', album: '', date: '2026-01-02T00:00:00.000Z' },
  {
    name: 'Strobe',
    artist: 'deadmau5',
    album: 'For Lack of a Better Name',
    date: '2025-05-01T00:00:00.000Z',
  },
];

const index = buildHistoryIndex(tracks);

describe('history search', () => {
  it('returns everything for a blank query', () => {
    expect(filterHistoryIndex(index, '   ')).toEqual(tracks);
  });

  it('matches title, artist and album ignoring case and diacritics', () => {
    expect(filterHistoryIndex(index, 'KOLSCH').map((track) => track.name)).toEqual(['Grey']);
    expect(filterHistoryIndex(index, 'saurebad').map((track) => track.name)).toEqual(['Säurebad']);
    expect(filterHistoryIndex(index, 'better name').map((track) => track.name)).toEqual(['Strobe']);
  });

  it('requires every term to appear across the track fields', () => {
    expect(filterHistoryIndex(index, 'stro deadmau5').map((track) => track.name)).toEqual([
      'Strobe',
    ]);
    expect(filterHistoryIndex(index, 'stro kolsch')).toEqual([]);
  });
});

describe('history sorting', () => {
  it('sorts by date in both directions', () => {
    expect(sortHistoryTracks(tracks, 'date', 'desc').map((track) => track.name)).toEqual([
      'Grey',
      'Säurebad',
      'Strobe',
    ]);
    expect(sortHistoryTracks(tracks, 'date', 'asc').map((track) => track.name)).toEqual([
      'Strobe',
      'Säurebad',
      'Grey',
    ]);
  });

  it('sorts titles and albums ignoring case and diacritics', () => {
    expect(sortHistoryTracks(tracks, 'name', 'asc').map((track) => track.name)).toEqual([
      'Grey',
      'Säurebad',
      'Strobe',
    ]);
    expect(sortHistoryTracks(tracks, 'name', 'desc').map((track) => track.name)).toEqual([
      'Strobe',
      'Säurebad',
      'Grey',
    ]);
    expect(sortHistoryTracks(tracks, 'album', 'asc').map((track) => track.album)).toEqual([
      '',
      '1977',
      'For Lack of a Better Name',
    ]);
  });

  it('sorts by artist ignoring case and diacritics', () => {
    expect(sortHistoryTracks(tracks, 'artist', 'asc').map((track) => track.artist)).toEqual([
      'deadmau5',
      'Deat Marotta',
      'Kölsch',
    ]);
    expect(sortHistoryTracks(tracks, 'artist', 'desc').map((track) => track.artist)).toEqual([
      'Kölsch',
      'Deat Marotta',
      'deadmau5',
    ]);
  });

  it('keeps the original newest-first order on ties', () => {
    const tied: HistoryTrack[] = [
      { name: 'B', artist: 'X', album: 'Same', date: '2026-01-03T00:00:00.000Z' },
      { name: 'A', artist: 'Y', album: 'Same', date: '2026-01-02T00:00:00.000Z' },
    ];

    expect(sortHistoryTracks(tied, 'album', 'asc').map((track) => track.name)).toEqual(['B', 'A']);
  });
});

describe('historyVersion', () => {
  it('changes when rows are added or the newest date changes', () => {
    const version = historyVersion(tracks);
    expect(historyVersion([...tracks])).toBe(version);
    expect(
      historyVersion([{ ...tracks[0]!, date: '2026-02-01T00:00:00.000Z' }, ...tracks.slice(1)]),
    ).not.toBe(version);
    expect(historyVersion(tracks.slice(1))).not.toBe(version);
    expect(historyVersion([])).toBe('0:');
  });
});

describe('loadHistory', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    });
    clearHistoryCache();
    fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            version: '3:x',
            updatedAt: '2026-12-23T10:00:00.000Z',
            tracks,
          }),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearHistoryCache();
  });

  it('records when the local copy was last refreshed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-23T10:00:00.000Z'));
      expect(readHistoryRefreshedAt()).toBeNull();

      await loadHistory();
      expect(readHistoryRefreshedAt()).toBe('2026-12-23T10:00:00.000Z');

      // A cached read does not download or move the timestamp.
      vi.setSystemTime(new Date('2026-12-23T10:30:00.000Z'));
      await loadHistory();
      expect(readHistoryRefreshedAt()).toBe('2026-12-23T10:00:00.000Z');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Refresh (or a new download) updates the persisted timestamp.
      await loadHistory(true);
      expect(readHistoryRefreshedAt()).toBe('2026-12-23T10:30:00.000Z');
      expect([...storage.values()]).toContain('2026-12-23T10:30:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('downloads once and serves later calls from the cache', async () => {
    const first = await loadHistory();
    const second = await loadHistory();

    expect(first).toEqual({
      version: '3:x',
      updatedAt: '2026-12-23T10:00:00.000Z',
      tracks,
    });
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refetches when forced and shares one in-flight request', async () => {
    const [a, b] = await Promise.all([loadHistory(), loadHistory()]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await loadHistory(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed download', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('Unauthorized', { status: 401 }));

    await expect(loadHistory()).rejects.toThrow(/401/);

    const payload = await loadHistory();
    expect(payload.tracks).toEqual(tracks);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
