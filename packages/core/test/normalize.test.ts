import { describe, expect, it } from 'vitest';
import {
  bracketNormalize,
  isArtistSetMatch,
  normalize,
  normalizeArtist,
  normalizeArtistSet,
  normalizeTitleKey,
  removeDiacritics,
  stripInvisible,
  stripVersionMarkers,
  titleNormalize,
} from '../src/matching/index.js';

describe('stripVersionMarkers', () => {
  it('removes bracketed version markers', () => {
    expect(stripVersionMarkers('Strobe (Radio Edit)')).toBe('Strobe ');
    expect(stripVersionMarkers('Strobe [album version]')).toBe('Strobe ');
    expect(stripVersionMarkers('Strobe (radio mix)')).toBe('Strobe ');
  });

  it('leaves bare markers and other mixes untouched', () => {
    expect(stripVersionMarkers('Strobe Radio Edit')).toBe('Strobe Radio Edit');
    expect(stripVersionMarkers('Strobe (Extended Mix)')).toBe('Strobe (Extended Mix)');
  });

  it('is not affected by call order (no shared regex state)', () => {
    const first = stripVersionMarkers('A (Radio Edit)');
    const second = stripVersionMarkers('B (Radio Edit)');
    expect(first).toBe('A ');
    expect(second).toBe('B ');
  });
});

describe('bracketNormalize', () => {
  it('unifies parentheses and brackets', () => {
    expect(bracketNormalize('A (B)')).toBe('A [B]');
    expect(bracketNormalize('A [B]')).toBe('A [B]');
  });
});

describe('stripInvisible', () => {
  it('removes zero-width characters', () => {
    expect(stripInvisible('Uva\u200bll')).toBe('Uvall');
    expect(stripInvisible('a\ufeffb\u2060c')).toBe('abc');
  });

  it('removes variation selectors', () => {
    expect(stripInvisible('a\ufe0fb')).toBe('ab');
  });

  it('treats null and undefined as empty', () => {
    expect(stripInvisible(null)).toBe('');
    expect(stripInvisible(undefined)).toBe('');
  });
});

describe('removeDiacritics', () => {
  it('strips combining accents', () => {
    expect(removeDiacritics('F\u00e9l\u00e9s')).toBe('Feles');
    expect(removeDiacritics('Fe\u0304le\u0304s')).toBe('Feles');
  });

  it('maps stroke letters that have no canonical decomposition', () => {
    expect(removeDiacritics('\u00d8')).toBe('O');
    expect(removeDiacritics('\u0142\u0141\u0111\u0110\u0127\u0126\u0131')).toBe('lLdDhHi');
  });

  it('normalizes full-width characters to ASCII', () => {
    expect(removeDiacritics('\uff21\uff22\uff23')).toBe('ABC');
  });
});

describe('normalize', () => {
  it('collapses whitespace and lowercases', () => {
    expect(normalize('  Deadmau5   Strobe  ')).toBe('deadmau5 strobe');
  });

  it('is idempotent', () => {
    const once = normalize('  K\u00f6lsch  ');
    expect(normalize(once)).toBe(once);
  });
});

describe('titleNormalize', () => {
  it('unifies bracket style for version markers', () => {
    expect(titleNormalize('Strobe (Radio Edit)')).toBe('strobe');
    expect(titleNormalize('Strobe [Radio Edit]')).toBe('strobe');
    expect(titleNormalize('Strobe (radio edit)')).toBe('strobe');
  });

  it('keeps mix content so different versions stay distinct', () => {
    expect(titleNormalize('Track (Original Mix)')).not.toBe(
      titleNormalize('Track (Extended Mix)'),
    );
  });

  it('collapses duplicated whitespace left by removed markers', () => {
    expect(titleNormalize('Track  (Album Version)  ')).toBe('track');
  });
});

describe('normalizeTitleKey', () => {
  it('treats parentheses and brackets as equal', () => {
    expect(normalizeTitleKey('Track (Remix)')).toBe(normalizeTitleKey('Track [Remix]'));
  });

  it('ignores case and accents', () => {
    expect(normalizeTitleKey('F\u00e9l\u00e9s')).toBe('feles');
  });
});

describe('normalizeArtist', () => {
  it('sorts artists so order does not matter', () => {
    expect(normalizeArtist('B, A')).toBe(normalizeArtist('A & B'));
  });

  it('accepts arrays', () => {
    expect(normalizeArtist(['B', 'A'])).toBe('a,b');
  });

  it('drops empty segments', () => {
    expect(normalizeArtist('A,')).toBe('a');
  });
});

describe('normalizeArtistSet', () => {
  it('splits on commas and ampersands', () => {
    expect([...normalizeArtistSet('A & B, C')].sort()).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty set for missing values', () => {
    expect(normalizeArtistSet(undefined).size).toBe(0);
    expect(normalizeArtistSet('').size).toBe(0);
  });
});

describe('isArtistSetMatch', () => {
  it('matches identical sets', () => {
    expect(isArtistSetMatch(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
  });

  it('matches when one set is a subset (featured artist)', () => {
    expect(isArtistSetMatch(new Set(['k\u00f6lsch']), new Set(['k\u00f6lsch', 'tiga']))).toBe(true);
    expect(isArtistSetMatch(new Set(['k\u00f6lsch', 'tiga']), new Set(['k\u00f6lsch']))).toBe(true);
  });

  it('rejects empty sets', () => {
    expect(isArtistSetMatch(new Set(), new Set(['a']))).toBe(false);
    expect(isArtistSetMatch(new Set(['a']), new Set())).toBe(false);
  });

  it('rejects disjoint sets', () => {
    expect(isArtistSetMatch(new Set(['a']), new Set(['b']))).toBe(false);
  });
});
