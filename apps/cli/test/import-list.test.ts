import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CandidateTrack, TidalPort } from '@tidal/core';
import { runImportList } from '../src/jobs/import-list.js';

const candidate = (overrides: Partial<CandidateTrack> = {}): CandidateTrack => ({
  id: '1',
  title: 'Säurebad',
  version: 'Deat Marotta Remix',
  fullTitle: 'Säurebad (Deat Marotta Remix)',
  artists: ['Deat Marotta'],
  ...overrides,
});

interface StubOptions {
  search?: (query: string) => CandidateTrack[];
  onAdd?: (ids: string[]) => void;
  existing?: string[];
}

const stubTidal = ({ search = () => [], onAdd, existing = [] }: StubOptions = {}): TidalPort => ({
  getUserPlaylists: async () => [],
  getPlaylistItems: async () => [],
  getPlaylistTrackIds: async () => new Set(existing),
  getTracks: async () => [],
  searchTracks: async (query) => search(query),
  getTrackDetails: async () => null,
  removeFromPlaylist: async () => ({ removed: 0 }),
  addToPlaylist: async (_playlistId, ids) => {
    onAdd?.(ids);
    return { added: ids.length, batches: 1 };
  },
  getRequestCount: () => 0,
});

const setup = (content: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'tidal-import-'));
  const source = join(dir, 'pending.txt');
  writeFileSync(source, content);
  return { dir, source };
};

describe('runImportList', () => {
  it('classifies imported, review and not-found lines', async () => {
    const { dir, source } = setup(
      ['Säurebad - Deat Marotta', 'Grey - Kölsch', 'Oblivion - Nobody', ''].join('\n'),
    );

    const added: string[] = [];
    const tidal = stubTidal({
      onAdd: (ids) => added.push(...ids),
      search: (query) => {
        const normalized = query.toLowerCase();
        if (normalized.includes('säurebad')) return [candidate()];
        if (normalized.includes('grey')) {
          return [
            candidate({
              id: 'g1',
              title: 'Grey',
              version: '',
              fullTitle: 'Grey',
              artists: ['Kölsch'],
            }),
            candidate({
              id: 'g2',
              title: 'Grey',
              version: '',
              fullTitle: 'Grey',
              artists: ['Kölsch', 'Tiga'],
            }),
          ];
        }
        return [];
      },
    });

    const result = await runImportList({
      tidal,
      playlistId: 'p',
      sourceFile: source,
      outputDir: dir,
      concurrency: 1,
    });

    expect(result.total).toBe(3);
    expect(result.imported.map((entry) => entry.line)).toEqual(['Säurebad - Deat Marotta']);
    expect(result.review.map((entry) => entry.line)).toEqual(['Grey - Kölsch']);
    expect(result.notFound).toEqual(['Oblivion - Nobody']);
    expect(added).toEqual(['1']);

    expect(readFileSync(join(dir, 'tidal_imported.txt'), 'utf8').trim()).toBe(
      'Säurebad - Deat Marotta',
    );
    expect(readFileSync(join(dir, 'tidal_needs_review.txt'), 'utf8')).toContain(
      'SOURCE: Grey - Kölsch',
    );
    expect(readFileSync(join(dir, 'tidal_not_found.txt'), 'utf8').trim()).toBe('Oblivion - Nobody');
    expect(existsSync(source)).toBe(false);
  });

  it('does not touch the playlist or the source file on a dry run', async () => {
    const { dir, source } = setup('Säurebad - Deat Marotta\n');
    const added: string[] = [];
    const tidal = stubTidal({
      onAdd: (ids) => added.push(...ids),
      search: (query) => (query.toLowerCase().includes('säurebad') ? [candidate()] : []),
    });

    const result = await runImportList({
      tidal,
      playlistId: 'p',
      sourceFile: source,
      outputDir: dir,
      dryRun: true,
    });

    expect(result.imported).toHaveLength(1);
    expect(added).toEqual([]);
    expect(existsSync(source)).toBe(true);
  });

  it('skips tracks that are already on the playlist', async () => {
    const { dir, source } = setup('Säurebad - Deat Marotta\n');
    const added: string[] = [];
    const tidal = stubTidal({
      existing: ['1'],
      onAdd: (ids) => added.push(...ids),
      search: (query) => (query.toLowerCase().includes('säurebad') ? [candidate()] : []),
    });

    const result = await runImportList({
      tidal,
      playlistId: 'p',
      sourceFile: source,
      outputDir: dir,
    });

    expect(result.added).toBe(0);
    expect(result.alreadyPresent).toBe(1);
    expect(added).toEqual([]);
  });

  it('handles a missing source file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tidal-import-'));
    const result = await runImportList({
      tidal: stubTidal(),
      playlistId: 'p',
      sourceFile: join(dir, 'nope.txt'),
      outputDir: dir,
    });

    expect(result.total).toBe(0);
    expect(result.imported).toEqual([]);
  });
});
