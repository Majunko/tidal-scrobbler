import { describe, expect, it } from 'vitest';
import { filterByTitle, foldForSearch } from '../src/lib/search';

const playlists = [
  { id: '1', title: 'Techno 2026' },
  { id: '2', title: 'Kölsch — Best Of' },
  { id: '3', title: 'Late night driving' },
  { id: '4', title: 'Âme live set' },
];

describe('foldForSearch', () => {
  it('lowercases and strips diacritics', () => {
    expect(foldForSearch('Kölsch')).toBe('kolsch');
    expect(foldForSearch('  ÂME ')).toBe('  ame ');
  });
});

describe('filterByTitle', () => {
  it('returns everything for an empty query', () => {
    expect(filterByTitle(playlists, '')).toEqual(playlists);
    expect(filterByTitle(playlists, '   ')).toEqual(playlists);
  });

  it('matches case-insensitively', () => {
    expect(filterByTitle(playlists, 'TECHNO').map((item) => item.id)).toEqual(['1']);
  });

  it('matches ignoring diacritics', () => {
    expect(filterByTitle(playlists, 'kolsch').map((item) => item.id)).toEqual(['2']);
    expect(filterByTitle(playlists, 'ame').map((item) => item.id)).toEqual(['4']);
  });

  it('matches a substring anywhere in the title', () => {
    expect(filterByTitle(playlists, 'night').map((item) => item.id)).toEqual(['3']);
  });

  it('returns an empty list when nothing matches', () => {
    expect(filterByTitle(playlists, 'zzz')).toEqual([]);
  });
});
