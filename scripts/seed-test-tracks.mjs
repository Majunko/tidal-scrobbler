// One-off tool to populate the configured playlist with N tracks from the
// listening history, twice each, so the cleanup can be tested with real data.
//
// Reads the web app's SQLite (config + encrypted secrets), so it must run where
// that database lives:
//
//   node scripts/seed-test-tracks.mjs --data-dir apps/web/data --count 100 --dry-run
//   node scripts/seed-test-tracks.mjs --data-dir apps/web/data --count 100 --apply
//
// Without --apply it only classifies and prints what it would add.
import { join } from 'node:path';
import {
  classifyLines,
  createSecretBox,
  createSqliteStorage,
  createTidalClient,
  loadOrCreateKey,
} from '../packages/core/dist/index.js';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const dataDir = arg('data-dir', 'apps/web/data');
const count = Number(arg('count', '100'));
const apply = args.includes('--apply');

if (!Number.isInteger(count) || count <= 0) {
  console.error('--count must be a positive integer');
  process.exit(1);
}

const storage = createSqliteStorage({ path: join(dataDir, 'scrobbles.db') });
await storage.connect();
await storage.ensureSchema();

const box = createSecretBox(loadOrCreateKey(join(dataDir, 'secret.key')));
const readSecret = async (key) => {
  const sealed = await storage.getSecret(key);
  return sealed ? box.decrypt(sealed) : null;
};

const clientId = await storage.getConfig('tidal_client_id');
const clientSecret = await readSecret('tidal_client_secret');
const playlistId = await storage.getConfig('playlist_id');
const playlistName = await storage.getConfig('playlist_name');

if (!clientId || !clientSecret || !playlistId) {
  console.error('Tidal credentials or playlist are not configured in', dataDir);
  process.exit(1);
}

let tokens = JSON.parse(await readSecret('tidal_tokens'));
const tokenStore = {
  get: () => tokens,
  save: async (next) => {
    tokens = next;
    await storage.setSecret('tidal_tokens', box.encrypt(JSON.stringify(next)));
  },
};

const tidal = createTidalClient({
  clientId,
  clientSecret,
  tokenStore,
  countryCode: (await storage.getConfig('country_code')) || 'US',
  locale: 'en-US',
});

const before = await tidal.getPlaylistItems(playlistId);
const existing = new Set(before.map((item) => item.id));
console.log(`Playlist : ${playlistName ?? '(unnamed)'} (${playlistId})`);
console.log(`Items    : ${before.length}`);

const history = await storage.getTracks();
const candidateTarget = Math.ceil(count * 1.3);
const step = Math.max(1, Math.floor(history.length / candidateTarget));
const candidates = [];
for (let index = 0; index < history.length && candidates.length < candidateTarget; index += step) {
  const track = history[index];
  candidates.push({
    name: track.name,
    artist: track.artist,
    line: `${track.name} - ${track.artist}`,
  });
}
console.log(`History  : ${history.length} tracks, testing ${candidates.length} candidates`);

const { items } = await classifyLines({
  tidal,
  lines: candidates,
  concurrency: 4,
  onProgress: (done, total) => {
    if (done % 10 === 0 || done === total) console.log(`  classified ${done}/${total}`);
  },
});

const selected = [];
const seen = new Set();
for (const item of items) {
  if (item.status !== 'imported' || !item.tidalId) continue;
  if (existing.has(String(item.tidalId)) || seen.has(item.tidalId)) continue;
  seen.add(item.tidalId);
  selected.push(item);
  if (selected.length >= count) break;
}

const importedCount = items.filter((item) => item.status === 'imported').length;
console.log(`Imported : ${importedCount} matches, ${selected.length} new for the playlist`);

if (selected.length === 0) {
  console.error('Nothing to add.');
  await storage.close();
  process.exit(1);
}

console.log('Sample   :');
for (const item of selected.slice(0, 5)) console.log(`  - ${item.line}`);

if (!apply) {
  console.log('\nDRY RUN: nothing was written. Re-run with --apply to add them.');
  await storage.close();
  process.exit(0);
}

const ids = selected.map((item) => item.tidalId);
const first = await tidal.addToPlaylist(playlistId, ids);
console.log(`\nAdded ${first.added} track(s) in ${first.batches} batch(es)`);

const second = await tidal.addToPlaylist(playlistId, ids);
console.log(`Added ${second.added} duplicate(s)`);

const after = await tidal.getPlaylistItems(playlistId);
console.log(`Playlist now: ${after.length} items (+${after.length - before.length})`);
console.log('\nNow run the cleanup from the web UI and open "Show removed track(s)".');

await storage.close();
