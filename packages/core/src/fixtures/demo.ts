import type { TrackRow } from '../storage/types.js';

export interface DemoPlaylistTrack {
  id: string;
  name: string;
  artist: string;
}

export interface DemoReviewCandidate {
  id: string;
  fullTitle: string;
  artists: string[];
  titleOk: boolean;
  artistOk: boolean;
}

export interface DemoReviewItem {
  line: string;
  candidates: DemoReviewCandidate[];
}

export interface DemoDataset {
  /** Listening history: 300 unique tracks. */
  tracks: TrackRow[];
  /** Tidal playlist as seen by the app: 120 items. */
  playlist: DemoPlaylistTrack[];
  /** Ambiguous imports waiting for a human decision. */
  review: DemoReviewItem[];
  cursors: { source: string; epoch: number }[];
  config: Record<string, string>;
}

const ARTISTS = [
  'Kölsch',
  'Tale of Us',
  'Âme',
  'Recondite',
  'Adriatique',
  'Mind Against',
  'Stephan Bodzin',
  'Maceo Plex',
  'Charlotte de Witte',
  'Amelie Lens',
  'Boris Brejcha',
  'Anfisa Letyago',
];

const TITLES = [
  'Grey',
  'Strobe',
  'Innerbloom',
  'Nightdrive',
  'Säurebad',
  'Uväll',
  'Feles',
  'Vermilion',
  'Agartha',
  'Solaris',
  'Orion',
  'Nova',
  'Eclipse',
  'Halo',
  'Prism',
  'Aurora',
  'Zenith',
  'Cascade',
  'Monolith',
  'Ritual',
  'Oblivion',
  'Parallax',
  'Umbra',
  'Cirrus',
  'Halcyon',
];

const REVIEW_LINES = [
  'Säurebad - Deat Marotta',
  'Vermilion (Original Mix) - Tale of Us',
  'Uväll - Âme',
  'Nightdrive - Recondite',
  'Grey - Kölsch',
  'Halcyon (Extended Mix) - Adriatique',
  'Prism - Mind Against',
  'Cascade - Stephan Bodzin',
  'Monolith - Maceo Plex',
  'Ritual - Charlotte de Witte',
  'Oblivion - Amelie Lens',
  'Cirrus - Boris Brejcha',
];

// Fixed dates so the dataset is byte-for-byte reproducible.
const BASE_EPOCH_MS = Date.UTC(2026, 8, 1, 0, 0, 0);
const STEP_MS = 3 * 60 * 60 * 1000;
const LISTENED_COUNT = 88;
const UNLISTENED_COUNT = 30;

const buildReviewItems = (): DemoReviewItem[] =>
  REVIEW_LINES.map((line, index) => {
    const separator = line.lastIndexOf(' - ');
    const name = line.slice(0, separator).trim();
    const artist = line.slice(separator + 3).trim();
    const suffix = String(index + 1).padStart(2, '0');
    return {
      line,
      candidates: [
        {
          id: `demo-${suffix}-a`,
          fullTitle: name,
          artists: [artist],
          titleOk: true,
          artistOk: true,
        },
        {
          id: `demo-${suffix}-b`,
          fullTitle: `${name} (Dub Mix)`,
          artists: [artist],
          titleOk: false,
          artistOk: true,
        },
        {
          id: `demo-${suffix}-c`,
          fullTitle: name,
          artists: [`${artist} Tribute Band`],
          titleOk: true,
          artistOk: false,
        },
      ],
    };
  });

/**
 * Deterministic dataset for the seeded demo and for integration tests.
 *
 * It intentionally contains the three cases that break naive matching:
 * a diacritic variant, a version marker, and an extra featured artist.
 */
export const buildDemoDataset = (): DemoDataset => {
  const tracks: TrackRow[] = [];
  let index = 0;
  for (const artist of ARTISTS) {
    for (const title of TITLES) {
      tracks.push({
        name: title,
        artist,
        album: 'Demo Catalogue',
        date: new Date(BASE_EPOCH_MS + index * STEP_MS).toISOString(),
      });
      index += 1;
    }
  }

  const listened: DemoPlaylistTrack[] = tracks.slice(0, LISTENED_COUNT).map((track, position) => ({
    id: `sp-${position + 1}`,
    name: track.name,
    artist: track.artist,
  }));

  // "Uväll" in the history vs "Uvall" on the playlist: diacritic normalisation.
  const diacritics = listened.find((track) => track.name === 'Uväll');
  if (diacritics) diacritics.name = 'Uvall';

  // "Strobe" in the history vs "Strobe (Radio Edit)" on the playlist: version marker.
  const versionMarker = listened.find((track) => track.name === 'Strobe');
  if (versionMarker) versionMarker.name = 'Strobe (Radio Edit)';

  // Subset artist match: the playlist lists a featured guest.
  const featured = listened[40];
  if (featured) featured.artist = `${featured.artist}, Guest`;

  const duplicates: DemoPlaylistTrack[] = [];
  for (const position of [20, 30]) {
    const source = listened[position];
    if (source) duplicates.push({ ...source, id: `sp-dup-${position + 1}` });
  }

  const unlistened: DemoPlaylistTrack[] = Array.from(
    { length: UNLISTENED_COUNT },
    (_, position) => ({
      id: `sp-new-${position + 1}`,
      name: `Unreleased ${String(position + 1).padStart(2, '0')}`,
      artist: 'Demo Collective',
    }),
  );

  return {
    tracks,
    playlist: [...listened, ...duplicates, ...unlistened],
    review: buildReviewItems(),
    cursors: [
      {
        source: 'listenbrainz',
        epoch: Math.floor((BASE_EPOCH_MS + (tracks.length - 1) * STEP_MS) / 1000),
      },
    ],
    config: {
      onboarding_done: 'true',
      source: 'listenbrainz',
      playlist_id: 'demo-playlist',
      playlist_name: 'Demo — Techno 2026',
      country_code: 'US',
    },
  };
};
