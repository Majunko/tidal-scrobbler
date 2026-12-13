import { writeFileSync } from 'node:fs';
import { TokenBucket, createStorage, createTidalClient, runCleanup } from '@tidal/core';
import { loadConfig } from '../config.js';
import { importHistory } from '../history/index.js';
import { printSameLine } from '../progress.js';
import { createEnvTokenStore } from '../token-store.js';

const PLAYLIST_SNAPSHOT_FILE = 'tidal_playlist.txt';

const main = async (): Promise<void> => {
  const config = loadConfig();
  const storage = createStorage({
    backend: config.dbBackend,
    sqlitePath: config.databasePath,
    databaseUrl: config.databaseUrl,
    ssl: config.databaseSsl,
  });
  await storage.connect();
  await storage.ensureSchema();

  const tidal = createTidalClient({
    clientId: config.tidal.clientId,
    clientSecret: config.tidal.clientSecret,
    tokenStore: createEnvTokenStore(process.env, config.envFile),
    limiter: new TokenBucket(),
    countryCode: config.tidal.countryCode,
    locale: config.tidal.locale,
  });

  console.log(`Source: ${config.source}`);
  await importHistory({
    storage,
    config,
    onLog: (message) => console.log(message),
    onProgress: (message) => console.log(message),
    onPage: (page, total) => printSameLine(`Fetched page ${page}/${total}`),
  });
  console.log('');

  const result = await runCleanup({
    tidal,
    storage,
    playlistId: config.playlistId,
    onLog: (message) => console.log(message),
  });

  const snapshot = result.survivors
    .filter((song) => song.name && song.artist)
    .map((song) => `${song.name} - ${song.artist}`);

  if (snapshot.length) {
    writeFileSync(PLAYLIST_SNAPSHOT_FILE, `${snapshot.join('\n')}\n`);
  }
  console.log(`\nSnapshot: ${PLAYLIST_SNAPSHOT_FILE} (${snapshot.length} tracks)`);
  console.log(
    `Summary: ${result.listened} listened, ${result.duplicates} duplicates, ${result.removed} removed.`,
  );
  console.log(`Upstream requests: ${tidal.getRequestCount()}`);

  await storage.close();
};

main().catch((error: unknown) => {
  console.error(`\nFailed: ${(error as Error).message}`);
  process.exitCode = 1;
});
