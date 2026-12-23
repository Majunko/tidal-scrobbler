import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildDemoDataset,
  createSqliteStorage,
  seedStorage,
  type CandidateTrack,
  type Storage,
  type TidalPort,
} from '@tidal/core';
import {
  getJobSnapshot,
  startImportList,
  subscribeJob,
  type JobSnapshot,
} from '../src/lib/server/jobs';

const candidate = (overrides: Partial<CandidateTrack> = {}): CandidateTrack => ({
  id: '1',
  title: 'Säurebad',
  version: '',
  fullTitle: 'Säurebad',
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

const waitFor = (id: string): Promise<JobSnapshot> =>
  new Promise((resolve) => {
    const current = getJobSnapshot(id);
    if (current && current.status !== 'running') {
      resolve(current);
      return;
    }
    const unsubscribe = subscribeJob(id, (snapshot) => {
      if (snapshot.status === 'running') return;
      unsubscribe();
      resolve(snapshot);
    });
  });

const lines = [
  { name: 'Fresh Import', artist: 'Deat Marotta', line: 'Fresh Import - Deat Marotta' },
  { name: 'Ambiguous', artist: 'Kölsch', line: 'Ambiguous - Kölsch' },
  { name: 'Oblivion', artist: 'Nobody', line: 'Oblivion - Nobody' },
];

let storage: Storage;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await seedStorage(storage, buildDemoDataset());
});

afterEach(async () => {
  await storage.close();
});

describe('import list job', () => {
  it('classifies lines, stores them and adds the unambiguous matches', async () => {
    const added: string[] = [];
    const tidal = stubTidal({
      onAdd: (ids) => added.push(...ids),
      search: (query) => {
        const normalized = query.toLowerCase();
        if (normalized.includes('fresh import')) {
          return [
            candidate({
              id: '1',
              title: 'Fresh Import',
              version: '',
              fullTitle: 'Fresh Import',
              artists: ['Deat Marotta'],
            }),
          ];
        }
        if (normalized.includes('ambiguous')) {
          return [
            candidate({
              id: 'g1',
              title: 'Ambiguous',
              version: '',
              fullTitle: 'Ambiguous',
              artists: ['Kölsch'],
            }),
            candidate({
              id: 'g2',
              title: 'Ambiguous',
              version: '',
              fullTitle: 'Ambiguous',
              artists: ['Kölsch', 'Tiga'],
            }),
          ];
        }
        return [];
      },
    });

    const job = startImportList({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      lines,
    });
    const final = await waitFor(job.id);

    expect(final.status).toBe('done');
    expect(final.result).toEqual({
      total: 3,
      imported: 1,
      duplicates: 0,
      review: 1,
      notfound: 1,
      added: 1,
      alreadyPresent: 0,
      alreadyInReview: 0,
    });
    expect(added).toEqual(['1']);

    expect(await storage.countImportItems('imported')).toBe(1);
    expect(await storage.countImportItems('review')).toBe(13); // 12 seeded + 1
    expect(await storage.countImportItems('notfound')).toBe(1);
  });

  it('does not re-add tracks already on the playlist', async () => {
    const added: string[] = [];
    const tidal = stubTidal({
      existing: ['1'],
      onAdd: (ids) => added.push(...ids),
      search: (query) =>
        query.toLowerCase().includes('fresh import')
          ? [candidate({ id: '1', title: 'Fresh Import', fullTitle: 'Fresh Import' })]
          : [],
    });

    const job = startImportList({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      lines: [lines[0]!],
    });
    const final = await waitFor(job.id);

    expect(final.result).toMatchObject({ imported: 1, added: 0, alreadyPresent: 1 });
    expect(added).toEqual([]);
  });

  it('counts two lines that resolve to the same Tidal id as one import', async () => {
    const added: string[] = [];
    const tidal = stubTidal({
      onAdd: (ids) => added.push(...ids),
      search: (query) =>
        query.toLowerCase().includes('fresh import')
          ? [candidate({ id: '1', title: 'Fresh Import', fullTitle: 'Fresh Import' })]
          : [],
    });

    const job = startImportList({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      lines: [lines[0]!, lines[0]!],
    });
    const final = await waitFor(job.id);

    expect(final.result).toEqual({
      total: 2,
      imported: 1,
      duplicates: 1,
      review: 0,
      notfound: 0,
      added: 1,
      alreadyPresent: 0,
      alreadyInReview: 0,
    });
    expect(added).toEqual(['1']);
  });

  it('skips lines that are already in the review queue', async () => {
    await storage.insertImportItems('batch-review', [
      { line: 'Ambiguous - Kölsch', status: 'review', candidates: '[]' },
    ]);
    const tidal = stubTidal();

    const job = startImportList({
      storage,
      tidal,
      playlistId: 'demo-playlist',
      lines: [lines[1]!],
    });
    const final = await waitFor(job.id);

    expect(final.result).toEqual({
      total: 0,
      imported: 0,
      duplicates: 0,
      review: 0,
      notfound: 0,
      added: 0,
      alreadyPresent: 0,
      alreadyInReview: 1,
    });
    expect(await storage.countImportItems('review')).toBe(13); // 12 seeded + 1
  });

  it('reports progress while searching', async () => {
    const tidal = stubTidal();
    const seen: number[] = [];
    const job = startImportList({ storage, tidal, playlistId: 'p', lines });
    subscribeJob(job.id, (snapshot) => seen.push(snapshot.done));

    await waitFor(job.id);

    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBe(3);
  });
});
