import { describe, expect, it } from 'vitest';
import { parseTrackLine } from '../src/index.js';

describe('parseTrackLine', () => {
  it('splits on the last " - "', () => {
    expect(parseTrackLine('Track - Remix - Artist')).toEqual({
      name: 'Track - Remix',
      artist: 'Artist',
      line: 'Track - Remix - Artist',
    });
  });

  it('keeps names with dashes intact', () => {
    expect(parseTrackLine('A - B - C')).toMatchObject({ name: 'A - B', artist: 'C' });
  });

  it('rejects malformed lines', () => {
    expect(parseTrackLine('')).toBeNull();
    expect(parseTrackLine('No separator')).toBeNull();
    expect(parseTrackLine(' - Artist')).toBeNull();
    expect(parseTrackLine('Name - ')).toBeNull();
  });

  it('trims surrounding whitespace', () => {
    expect(parseTrackLine('  Name - Artist  ')).toMatchObject({
      name: 'Name',
      artist: 'Artist',
    });
  });
});
