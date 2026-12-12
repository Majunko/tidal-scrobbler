import { describe, expect, it } from 'vitest';
import { sortPlaylists } from '../src/lib/sort';

const playlists = [
  { id: '1', title: 'Techno 2026', lastModifiedAt: '2026-11-01T10:00:00.000Z', numberOfItems: 10 },
  {
    id: '2',
    title: 'Âme live set',
    lastModifiedAt: '2026-12-01T10:00:00.000Z',
    numberOfItems: 300,
  },
  { id: '3', title: 'B-Sides', lastModifiedAt: null, numberOfItems: null },
  { id: '4', title: 'Archive', lastModifiedAt: '2025-01-01T10:00:00.000Z', numberOfItems: 5 },
];

describe('sortPlaylists', () => {
  it('sorts by name, ignoring case and accents', () => {
    expect(sortPlaylists(playlists, 'name').map((item) => item.id)).toEqual(['2', '4', '3', '1']);
  });

  it('sorts by last modification, newest first, with nulls last', () => {
    expect(sortPlaylists(playlists, 'modified').map((item) => item.id)).toEqual([
      '2',
      '1',
      '4',
      '3',
    ]);
  });

  it('sorts by number of tracks, most first, with nulls last', () => {
    expect(sortPlaylists(playlists, 'tracks').map((item) => item.id)).toEqual(['2', '1', '4', '3']);
  });

  it('sorts by number of tracks, fewest first, with nulls last', () => {
    expect(sortPlaylists(playlists, 'tracks-asc').map((item) => item.id)).toEqual([
      '4',
      '1',
      '2',
      '3',
    ]);
  });

  it('breaks ties by name', () => {
    const tied = [
      { id: 'b', title: 'Beta', lastModifiedAt: '2026-01-01T00:00:00.000Z', numberOfItems: 5 },
      { id: 'a', title: 'Alpha', lastModifiedAt: '2026-01-01T00:00:00.000Z', numberOfItems: 5 },
    ];
    expect(sortPlaylists(tied, 'modified').map((item) => item.id)).toEqual(['a', 'b']);
    expect(sortPlaylists(tied, 'tracks').map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('treats an invalid date as missing', () => {
    const invalid = [
      { id: 'x', title: 'X', lastModifiedAt: 'not-a-date', numberOfItems: 1 },
      { id: 'y', title: 'Y', lastModifiedAt: '2026-01-01T00:00:00.000Z', numberOfItems: 1 },
    ];
    expect(sortPlaylists(invalid, 'modified').map((item) => item.id)).toEqual(['y', 'x']);
  });

  it('keeps the server order when no playlist has a date', () => {
    const undated = [
      { id: 'z', title: 'Zeta', lastModifiedAt: null, numberOfItems: 1 },
      { id: 'a', title: 'Alpha', lastModifiedAt: null, numberOfItems: 1 },
    ];
    expect(sortPlaylists(undated, 'modified').map((item) => item.id)).toEqual(['z', 'a']);
  });

  it('keeps the server order when no playlist has a track count', () => {
    const uncounted = [
      { id: 'z', title: 'Zeta', lastModifiedAt: null, numberOfItems: null },
      { id: 'a', title: 'Alpha', lastModifiedAt: null, numberOfItems: null },
    ];
    expect(sortPlaylists(uncounted, 'tracks').map((item) => item.id)).toEqual(['z', 'a']);
  });

  it('ignores undefined metadata from an older payload', () => {
    const stale = [
      { id: 'z', title: 'Zeta', lastModifiedAt: undefined, numberOfItems: undefined },
      { id: 'a', title: 'Alpha', lastModifiedAt: undefined, numberOfItems: undefined },
    ] as unknown as {
      id: string;
      title: string;
      lastModifiedAt: string | null;
      numberOfItems: number | null;
    }[];

    expect(sortPlaylists(stale, 'modified').map((item) => item.id)).toEqual(['z', 'a']);
    expect(sortPlaylists(stale, 'tracks').map((item) => item.id)).toEqual(['z', 'a']);
  });

  it('does not mutate the input', () => {
    const original = [...playlists];
    sortPlaylists(playlists, 'name');
    expect(playlists).toEqual(original);
  });
});
