import fs from 'node:fs';
import { compareSongsAlreadyListened, parseTrackLine, type Storage } from '@tidal/core';
import { fetchTopTracks, type BeatportTrack } from './api.js';

const SCRAPED_FILE = 'beatport_scraped.txt';
const PENDING_FILE = 'beatport_pending.txt';
const URLS_FILE = 'beatport_urls.txt';
const PLAYLIST_SNAPSHOT_FILE = 'tidal_playlist.txt';
const DEFAULT_URL = 'https://www.beatport.com/genre/techno-raw-deep-hypnotic/92/top-100';
const GENRE_ID_FROM_URL = /\/genre\/[^/]+\/(\d+)\/top-100/i;
const DUPLICATED_VERSION_RX = /^(.*?)\(([^()]*)\)\s*[-–—]?\s*\2\s*$/i;

/** Beatport sometimes doubles the version: "X (Y) Y" -> "X (Y)". */
const collapseDuplicatedVersion = (name: string): string =>
  name.replace(DUPLICATED_VERSION_RX, '$1($2)');

const extractGenreId = (url: string): number | null => {
  const match = url.match(GENRE_ID_FROM_URL);
  return match?.[1] ? Number(match[1]) : null;
};

const resolveUrls = (): string[] => {
  try {
    if (fs.existsSync(URLS_FILE)) {
      const urls = fs
        .readFileSync(URLS_FILE, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'));
      if (urls.length) return urls;
    }
  } catch (error) {
    console.warn(`Could not read ${URLS_FILE}: ${(error as Error).message}`);
  }
  return [DEFAULT_URL];
};

const trackKey = (track: { name: string; artist: string | string[] }): string =>
  `${track.name}|||${Array.isArray(track.artist) ? track.artist.join(', ') : track.artist}`;

const scrapeGenre = async (url: string): Promise<BeatportTrack[]> => {
  const genreId = extractGenreId(url);
  if (!genreId) {
    console.error(`Could not determine genre id from URL: ${url}`);
    return [];
  }
  try {
    const tracks = await fetchTopTracks(genreId, 100);
    if (tracks.length) {
      console.log(`Fetched ${tracks.length} track(s) from the Beatport API.`);
      return tracks;
    }
  } catch (error) {
    console.error(`Error fetching Beatport: ${(error as Error).message}`);
  }
  return [];
};

export const runScraper = async (): Promise<number> => {
  const urls = resolveUrls();
  console.log(`Scraping ${urls.length} URL(s):`);
  for (const url of urls) console.log(`  - ${url}`);

  const all: BeatportTrack[] = [];
  const seen = new Set<string>();
  for (const url of urls) {
    for (const track of await scrapeGenre(url)) {
      const key = trackKey(track);
      if (!seen.has(key)) {
        seen.add(key);
        all.push(track);
      }
    }
  }

  if (all.length) {
    const content = all
      .map((track) => `${track.name} - ${track.artist.join(', ')}`)
      .join('\n');
    fs.writeFileSync(SCRAPED_FILE, `${content}\n`);
  } else {
    console.warn(`Skipping write to ${SCRAPED_FILE}: no tracks fetched.`);
  }

  console.log(`Scraped: ${all.length}`);
  return all.length;
};

export const runBeatportCheck = async (storage: Storage): Promise<void> => {
  if (!fs.existsSync(SCRAPED_FILE)) {
    console.log(`No ${SCRAPED_FILE} found. Skipping check.`);
    return;
  }

  const beatportTracks = fs
    .readFileSync(SCRAPED_FILE, 'utf8')
    .split('\n')
    .map(parseTrackLine)
    .filter((track): track is NonNullable<typeof track> => Boolean(track))
    .map((track) => ({ ...track, name: collapseDuplicatedVersion(track.name) }));

  if (!beatportTracks.length) {
    console.log(`No valid tracks found in ${SCRAPED_FILE}.`);
    return;
  }

  let remaining = beatportTracks;
  let onPlaylist: typeof beatportTracks = [];
  if (fs.existsSync(PLAYLIST_SNAPSHOT_FILE)) {
    const playlistTracks = fs
      .readFileSync(PLAYLIST_SNAPSHOT_FILE, 'utf8')
      .split('\n')
      .map(parseTrackLine)
      .filter((track): track is NonNullable<typeof track> => Boolean(track));
    if (playlistTracks.length) {
      onPlaylist = compareSongsAlreadyListened(remaining, playlistTracks);
      const keys = new Set(onPlaylist.map(trackKey));
      remaining = remaining.filter((track) => !keys.has(trackKey(track)));
    }
  } else {
    console.log(`No ${PLAYLIST_SNAPSHOT_FILE} found (run \`start\` to refresh it).`);
  }

  const history = await storage.getTracks();
  const found = compareSongsAlreadyListened(remaining, history);
  const foundKeys = new Set(found.map(trackKey));
  const pending = remaining.filter((track) => !foundKeys.has(trackKey(track)));

  fs.writeFileSync(PENDING_FILE, pending.map((track) => track.line).join('\n'));

  console.log('--- Beatport check ---');
  console.log(`Input:       ${beatportTracks.length}`);
  console.log(`On playlist: ${onPlaylist.length}`);
  console.log(`In history:  ${found.length}`);
  console.log(`Pending:     ${pending.length}`);
  console.log(`Written:     ${PENDING_FILE}`);
};

export const runBeatportPipeline = async (storage: Storage): Promise<void> => {
  const scraped = await runScraper();
  if (scraped === 0) {
    console.log('Skipping the check because nothing was scraped.');
    return;
  }
  await runBeatportCheck(storage);
};
