import { describe, expect, it } from 'vitest';
import { compareSongsAlreadyListened } from '../src/matching/index.js';
import type { TrackLike } from '../src/matching/index.js';

const db = (...tracks: TrackLike[]) => tracks;

describe('compareSongsAlreadyListened', () => {
  it('returns nothing when the database is empty', () => {
    expect(compareSongsAlreadyListened([{ name: 'Strobe', artist: 'deadmau5' }], [])).toEqual([]);
  });

  it('matches an exact title and artist', () => {
    const tidal = [{ name: 'Strobe', artist: 'deadmau5' }];
    expect(compareSongsAlreadyListened(tidal, db({ name: 'Strobe', artist: 'deadmau5' }))).toEqual(
      tidal,
    );
  });

  it('ignores case', () => {
    const tidal = [{ name: 'STROBE', artist: 'DEADMAU5' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'strobe', artist: 'deadmau5' })),
    ).toHaveLength(1);
  });

  it('ignores artist order', () => {
    const tidal = [{ name: 'Track', artist: 'B, A' }];
    expect(compareSongsAlreadyListened(tidal, db({ name: 'Track', artist: 'A & B' }))).toHaveLength(
      1,
    );
  });

  it('matches across diacritics', () => {
    const tidal = [{ name: 'Feles', artist: 'Uvall' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' })),
    ).toHaveLength(1);
  });

  it('matches across bracket styles', () => {
    const tidal = [{ name: 'Nightdrive [Original Mix]', artist: 'X' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Nightdrive (Original Mix)', artist: 'X' })),
    ).toHaveLength(1);
  });

  it('matches when the database version carries a radio-edit marker', () => {
    const tidal = [{ name: 'Strobe', artist: 'deadmau5' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Strobe (Radio Edit)', artist: 'deadmau5' })),
    ).toHaveLength(1);
  });

  it('matches when artists only partially overlap (featured artist)', () => {
    const tidal = [{ name: 'Grey', artist: 'K\u00f6lsch, Tiga' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Grey', artist: 'K\u00f6lsch' })),
    ).toHaveLength(1);
  });

  it('does not match the same title by a different artist', () => {
    const tidal = [{ name: 'Grey', artist: 'K\u00f6lsch' }];
    expect(compareSongsAlreadyListened(tidal, db({ name: 'Grey', artist: 'Tiga' }))).toEqual([]);
  });

  it('does not match unrelated tracks', () => {
    const tidal = [{ name: 'Innerbloom', artist: 'R\u00dcF\u00dcS DU SOL' }];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Strobe', artist: 'R\u00dcF\u00dcS DU SOL' })),
    ).toEqual([]);
  });

  it('fuzzy-matches a single typo in a long title', () => {
    const tidal = [{ name: 'Innerbloom Extende Mix', artist: 'RUFUS DU SOL' }];
    expect(
      compareSongsAlreadyListened(
        tidal,
        db({ name: 'Innerbloom Extended Mix', artist: 'RUFUS DU SOL' }),
      ),
    ).toHaveLength(1);
  });

  it('preserves the original objects and their extra fields', () => {
    const tidal = [{ name: 'Strobe', artist: 'deadmau5', id: 42, itemId: 'abc' }];
    const [matched] = compareSongsAlreadyListened(
      tidal,
      db({ name: 'Strobe', artist: 'deadmau5' }),
    );
    expect(matched).toBe(tidal[0]);
    expect(matched).toMatchObject({ id: 42, itemId: 'abc' });
  });

  it('keeps duplicates from the playlist, matching each occurrence', () => {
    const tidal = [
      { name: 'Strobe', artist: 'deadmau5', id: 1 },
      { name: 'Strobe', artist: 'deadmau5', id: 2 },
    ];
    expect(
      compareSongsAlreadyListened(tidal, db({ name: 'Strobe', artist: 'deadmau5' })),
    ).toHaveLength(2);
  });

  it('skips tracks without a usable artist', () => {
    const tidal = [{ name: 'Strobe', artist: '' }];
    expect(compareSongsAlreadyListened(tidal, db({ name: 'Strobe', artist: 'deadmau5' }))).toEqual(
      [],
    );
  });
});
