import { describe, expect, it } from 'vitest';
import { uniqueImports } from '../src/index.js';

describe('uniqueImports', () => {
  it('keeps the first line per Tidal id', () => {
    expect(
      uniqueImports([
        { line: 'Rings Of Light - Extended - Sven Vath', id: '566295998' },
        { line: 'Rings Of Light - Extended Knarz Mix - Sven Vath', id: '566295999' },
        { line: 'Rings Of Light (Knarz Mix) - Sven Vath', id: '566295999' },
      ]),
    ).toEqual([
      { line: 'Rings Of Light - Extended - Sven Vath', id: '566295998' },
      { line: 'Rings Of Light - Extended Knarz Mix - Sven Vath', id: '566295999' },
    ]);
  });

  it('returns an empty array for an empty input', () => {
    expect(uniqueImports([])).toEqual([]);
  });

  it('keeps distinct ids in order', () => {
    expect(
      uniqueImports([
        { line: 'a', id: '2' },
        { line: 'b', id: '1' },
      ]).map((entry) => entry.id),
    ).toEqual(['2', '1']);
  });
});
