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

/** A plain, versionless edition unless the test overrides it. */
const candidate = (overrides: Partial<CandidateTrack> = {}): CandidateTrack => ({
  id: '1',
  title: 'Säurebad',
  version: '',
  fullTitle: 'Säurebad',
  artists: ['Deat Marotta'],
  ...overrides,
});

const versioned = (overrides: Partial<CandidateTrack> = {}): CandidateTrack =>
  candidate({
    version: 'Deat Marotta Remix',
    fullTitle: 'Säurebad (Deat Marotta Remix)',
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
    expect(sameStrictTitle('Säurebad (Deat Marotta Remix)', versioned())).toBe(true);
    expect(sameStrictTitle('Säurebad', candidate())).toBe(true);
  });

  it('matches a bare version against a parenthesized one', () => {
    expect(sameStrictTitle('Säurebad Deat Marotta Remix', versioned())).toBe(true);
  });

  it('does not match a versionless name against a versioned edition', () => {
    expect(sameStrictTitle('Säurebad', versioned())).toBe(false);
  });

  it('does not treat different editions as the same title', () => {
    const extended = versioned({ version: 'Extended Mix', fullTitle: 'Säurebad (Extended Mix)' });
    expect(sameStrictTitle('Säurebad (Original Mix)', extended)).toBe(false);
  });

  it('rejects a different non-mix version', () => {
    const live = versioned({ version: 'Live in Berlin', fullTitle: 'Säurebad (Live in Berlin)' });
    expect(sameStrictTitle('Säurebad (Original Mix)', live)).toBe(false);
  });

  it('matches a version appended both parenthesized and bare', () => {
    const full = candidate({
      title: 'Full Method Jacket',
      version: 'Chris Liebing Repaint',
      fullTitle: 'Full Method Jacket (Chris Liebing Repaint)',
      artists: ['Chris Liebing'],
    });
    expect(
      sameStrictTitle('Full Method Jacket (Chris Liebing Repaint) Chris Liebing Repaint', full),
    ).toBe(true);
  });
});

describe('titleMatch', () => {
  it('falls back to fuzzy matching for a near-identical title', () => {
    const near = candidate({
      title: 'Säurebad Deat Marotta Remixx',
      fullTitle: 'Säurebad Deat Marotta Remixx',
    });
    expect(titleMatch('Säurebad Deat Marotta Remix', near)).toBe(true);
  });

  it('is stricter than the playlist matcher: a single dropped letter is rejected', () => {
    const long = candidate({
      title: 'Innerbloom Extended Mix',
      fullTitle: 'Innerbloom Extended Mix',
      artists: ['RUFUS DU SOL'],
    });
    expect(titleMatch('Innerbloom Extende Mix', long)).toBe(false);
  });

  it('does not fuzzy-match across versions', () => {
    const base = candidate({ title: 'Rings Of Light', fullTitle: 'Rings Of Light' });
    expect(titleMatch('Rings Of Light - Extended', base)).toBe(false);
  });

  it('does not match unrelated titles', () => {
    const other = candidate({ title: 'Grey', fullTitle: 'Grey' });
    expect(titleMatch('Oblivion', other)).toBe(false);
  });
});

describe('dedupeMatches', () => {
  it('collapses ids for the same edition', () => {
    const matches = [candidate({ id: '1' }), candidate({ id: '2' })];
    expect(dedupeMatches(matches).map((match) => match.id)).toEqual(['1']);
  });

  it('keeps different editions separate', () => {
    const matches = [
      candidate({ id: '1' }),
      candidate({ id: '2' }),
      versioned({ id: '3', version: 'Extended Mix', fullTitle: 'Säurebad (Extended Mix)' }),
    ];
    expect(dedupeMatches(matches).map((match) => match.id)).toEqual(['1', '3']);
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

describe('versioned editions (Rings Of Light)', () => {
  const artists = ['Sven Väth', 'Roman Flügel'];
  const editions: CandidateTrack[] = [
    { id: '566295996', title: 'Rings Of Light', version: '', fullTitle: 'Rings Of Light', artists },
    {
      id: '566295997',
      title: 'Rings Of Light',
      version: 'Knarz Mix',
      fullTitle: 'Rings Of Light (Knarz Mix)',
      artists,
    },
    {
      id: '566295998',
      title: 'Rings Of Light - Extended',
      version: '',
      fullTitle: 'Rings Of Light - Extended',
      artists,
    },
    {
      id: '566295999',
      title: 'Rings Of Light - Extended',
      version: 'Knarz Mix',
      fullTitle: 'Rings Of Light - Extended (Knarz Mix)',
      artists,
    },
  ];

  const classify = (
    name: string,
    candidates: CandidateTrack[] = editions,
    artist = 'Sven Vath, Roman Flügel',
  ) => classifyCandidate(scoreCandidates(candidates, name, artist));

  it('imports the extended Knarz Mix when the source appends the version bare', () => {
    expect(classify('Rings Of Light - Extended Knarz Mix')).toEqual({
      type: 'import',
      id: '566295999',
    });
  });

  it('imports the extended edition when the source has no mix suffix', () => {
    expect(classify('Rings Of Light - Extended')).toEqual({ type: 'import', id: '566295998' });
  });

  it('keeps every edition as a different match key', () => {
    expect(new Set(editions.map(candidateMatchKey)).size).toBe(4);
  });

  it('only the exact edition passes strict matching', () => {
    const name = 'Rings Of Light - Extended Knarz Mix';
    expect(editions.map((edition) => sameStrictTitle(name, edition))).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it('does not import the base edition when the requested version exists separately', () => {
    const result = classify('Rings Of Light - Extended Knarz Mix', [editions[0] as CandidateTrack]);
    expect(result.type).not.toBe('import');
  });

  it('treats two ids for the same edition as one import', () => {
    const duplicates = [
      candidate({
        id: '20',
        version: 'Extended Mix',
        fullTitle: 'Foo (Extended Mix)',
        artists: ['Bar'],
      }),
      candidate({
        id: '21',
        title: 'Foo (Extended Mix)',
        fullTitle: 'Foo (Extended Mix)',
        artists: ['Bar'],
      }),
    ];
    expect(classify('Foo (Extended Mix)', duplicates, 'Bar')).toEqual({
      type: 'import',
      id: '20',
    });
  });
});
