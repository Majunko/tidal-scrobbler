import { describe, expect, it } from 'vitest';
import { findDuplicateTracks } from '../src/matching/index.js';

describe('findDuplicateTracks', () => {
  it('returns the second occurrence and keeps the first in place', () => {
    const first = { name: 'Strobe', artist: 'deadmau5' };
    const second = { name: 'strobe', artist: 'Deadmau5' };
    expect(findDuplicateTracks([first, second])).toEqual([second]);
  });

  it('detects duplicates across diacritics and invisible characters', () => {
    const duplicates = findDuplicateTracks([
      { name: 'Feles', artist: 'Uvall' },
      { name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' },
      { name: 'Fe\u0304le\u0304s', artist: 'Uva\u200bll' },
    ]);
    expect(duplicates).toHaveLength(2);
  });

  it('ignores artist order', () => {
    expect(
      findDuplicateTracks([
        { name: 'Grey', artist: 'A, B' },
        { name: 'Grey', artist: 'B & A' },
      ]),
    ).toHaveLength(1);
  });

  it('treats different mixes as different tracks', () => {
    expect(
      findDuplicateTracks([
        { name: 'Track (Original Mix)', artist: 'X' },
        { name: 'Track (Extended Mix)', artist: 'X' },
      ]),
    ).toEqual([]);
  });

  it('treats the same mix written with different brackets as a duplicate', () => {
    expect(
      findDuplicateTracks([
        { name: 'Track (Original Mix)', artist: 'X' },
        { name: 'Track [Original Mix]', artist: 'X' },
      ]),
    ).toHaveLength(1);
  });

  it('returns an empty array when there are no duplicates', () => {
    expect(
      findDuplicateTracks([
        { name: 'A', artist: 'X' },
        { name: 'B', artist: 'X' },
      ]),
    ).toEqual([]);
  });

  it('handles an empty list', () => {
    expect(findDuplicateTracks([])).toEqual([]);
  });
});
