import { createFakeTidalClient, type FakeTrack } from '../tidal/fake.js';
import type { TidalPort } from '../tidal/types.js';
import { buildDemoDataset, type DemoDataset } from './demo.js';

export interface DemoClientOptions {
  dataset?: DemoDataset;
  latencyMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
}

/**
 * Tidal client for the seeded demo: the playlist and the searchable catalogue
 * come from `buildDemoDataset()`, so the demo shows real matching results
 * without a single network call.
 */
export const createDemoTidalClient = ({
  dataset = buildDemoDataset(),
  latencyMs = 200,
  sleepImpl,
}: DemoClientOptions = {}): TidalPort => {
  const playlist: FakeTrack[] = dataset.playlist.map((track) => ({
    id: track.id,
    name: track.name,
    artist: track.artist,
  }));

  const catalogue: FakeTrack[] = [
    ...dataset.tracks.map((track, index) => ({
      id: `hist-${index + 1}`,
      name: track.name,
      artist: track.artist,
    })),
    ...dataset.review.flatMap((item) =>
      item.candidates.map((candidate) => ({
        id: candidate.id,
        name: candidate.fullTitle,
        artist: candidate.artists,
      })),
    ),
  ];

  return createFakeTidalClient({
    playlist,
    catalogue,
    latencyMs,
    sleepImpl,
    playlistTitle: dataset.config.playlist_name ?? 'Demo playlist',
  });
};
