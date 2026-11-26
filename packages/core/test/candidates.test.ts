import { describe, expect, it } from 'vitest';
import {
  candidateMatchKey,
  classifyCandidate,
  cleanQuery,
  dedupeMatches,
  diacriticless,
  dropParenGroups,
  sameStrictTitle,
  scoreCandidates,
  stripMixMarkers,
  stripTrailingVersion,
  titleMatch,
} from '../src/matching/index.js';
import type { CandidateTrack } from '../src/matching/index.js';

const candidate = (overrides: Partial<CandidateTrack> = {}): CandidateTrack => ({
  id: '1',
  title: 'Säurebad',
  version: 'Deat Marotta Remix',
  fullTitle: 'Säurebad (Deat Marotta Remix)',
  artists: ['Deat Marotta'],
  ...overrides,
});

describe('cleanQuery', () => {
  it('keeps inner content but removes brackets', () => {
    expect(cleanQuery('Lee Osborne (CA)')).toBe('Lee Osborne CA');
    expect(cleanQuery('Track {Live}')).toBe('Track Live');
  });

  it('strips invisible characters', () => {
    expect(cleanQuery('Uva\u200bll')).toBe('Uvall');
  });
});

describe('dropParenGroups', () => {
  it('removes parenthetical groups entirely', () => {
    expect(dropParenGroups('Lee Osborne (CA)')).toBe('Lee Osborne');
    expect(dropParenGroups('Ready (Hard Techno Mix)')).toBe('Ready');
  });
});

describe('diacriticless', () => {
  it('folds diacritics', () => {
    expect(diacriticless('Uväll')).toBe('Uvall');
  });
});

describe('stripMixMarkers', () => {
  it('drops mix-like bracketed groups', () => {
    expect(stripMixMarkers('Track (Original Mix)')).toBe('Track');
    expect(stripMixMarkers('Track (Extended Mix)')).toBe('Track');
  });

  it('keeps non-mix bracketed groups', () => {
    expect(stripMixMarkers('Track (Live in Berlin)')).toBe('Track (Live in Berlin)');
  });

  it('drops a trailing dash version', () => {
    expect(stripMixMarkers('Track - Club Mix')).toBe('Track');
  });
});

describe('stripTrailingVersion', () => {
  it('strips a bare trailing version', () => {
    expect(stripTrailingVersion('saurebad deat marotta remix', 'Deat Marotta Remix')).toBe(
      'saurebad',
    );
  });

  it('returns null when the version is not present', () => {
    expect(stripTrailingVersion('saurebad', 'Deat Marotta Remix')).toBeNull();
  });
});

describe('sameStrictTitle', () => {
  it('matches identical titles', () => {
    expect(sameStrictTitle('Säurebad (Deat Marotta Remix)', candidate())).toBe(true);
  });

  it('matches a bare version against a parenthesized one', () => {
    expect(sameStrictTitle('Säurebad Deat Marotta Remix', candidate())).toBe(true);
  });

  it('matches a base title when the candidate version is known', () => {
    expect(sameStrictTitle('Säurebad', candidate())).toBe(true);
  });

  it('treats different mix markers as the same title (mix markers are noise)', () => {
    const extended = candidate({
      version: 'Extended Mix',
      fullTitle: 'Säurebad (Extended Mix)',
    });
    expect(sameStrictTitle('Säurebad (Original Mix)', extended)).toBe(true);
  });

  it('rejects a different non-mix version', () => {
    const live = candidate({
      title: 'Säurebad',
      version: 'Live in Berlin',
      fullTitle: 'Säurebad (Live in Berlin)',
    });
    expect(sameStrictTitle('Säurebad (Original Mix)', live)).toBe(false);
  });
});

describe('titleMatch', () => {
  it('falls back to fuzzy matching for a near-identical title', () => {
    const near = candidate({
      title: 'Säurebad Deat Marotta Remixx',
      version: '',
      fullTitle: 'Säurebad Deat Marotta Remixx',
      artists: ['Deat Marotta'],
    });
    expect(titleMatch('Säurebad Deat Marotta Remix', near)).toBe(true);
  });

  it('is stricter than the playlist matcher: a single dropped letter is rejected', () => {
    const long = candidate({
      title: 'Innerbloom Extended Mix',
      version: '',
      fullTitle: 'Innerbloom Extended Mix',
      artists: ['RUFUS DU SOL'],
    });
    expect(titleMatch('Innerbloom Extende Mix', long)).toBe(false);
  });

  it('does not match unrelated titles', () => {
    const other = candidate({ title: 'Grey', version: '', fullTitle: 'Grey' });
    expect(titleMatch('Oblivion', other)).toBe(false);
  });
});

describe('dedupeMatches', () => {
  it('collapses ids for the same title and artists, even across mix markers', () => {
    const matches = [
      candidate({ id: '1' }),
      candidate({ id: '2' }),
      candidate({ id: '3', fullTitle: 'Säurebad (Extended Mix)', version: 'Extended Mix' }),
    ];
    expect(dedupeMatches(matches).map((match) => match.id)).toEqual(['1']);
  });

  it('ignores artist order in the key', () => {
    expect(candidateMatchKey(candidate({ artists: ['B', 'A'] }))).toBe(
      candidateMatchKey(candidate({ artists: ['A & B'] })),
    );
  });
});

describe('scoreCandidates + classifyCandidate', () => {
  it('imports a single strong match', () => {
    const scored = scoreCandidates([candidate()], 'Säurebad', 'Deat Marotta');
    expect(scored[0]).toMatchObject({ titleOk: true, artistOk: true });
    expect(classifyCandidate(scored)).toEqual({ type: 'import', id: '1' });
  });

  it('imports when two ids are the same track', () => {
    const scored = scoreCandidates(
      [candidate({ id: '1' }), candidate({ id: '2' })],
      'Säurebad',
      'Deat Marotta',
    );
    expect(classifyCandidate(scored)).toEqual({ type: 'import', id: '1' });
  });

  it('flags review when several distinct matches exist', () => {
    const scored = scoreCandidates(
      [candidate({ id: '1' }), candidate({ id: '2', artists: ['Deat Marotta', 'Guest'] })],
      'Säurebad',
      'Deat Marotta',
    );
    expect(classifyCandidate(scored)).toEqual({ type: 'review' });
  });

  it('flags review when the title matches but the artist does not', () => {
    const scored = scoreCandidates([candidate()], 'Säurebad', 'Someone Else');
    expect(scored[0]).toMatchObject({ titleOk: true, artistOk: false });
    expect(classifyCandidate(scored)).toEqual({ type: 'review' });
  });

  it('reports not found when nothing matches', () => {
    const scored = scoreCandidates([candidate()], 'Oblivion', 'Someone Else');
    expect(classifyCandidate(scored)).toEqual({ type: 'notfound' });
  });
});
