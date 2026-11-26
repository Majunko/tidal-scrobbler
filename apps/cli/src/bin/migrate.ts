import { TokenBucket, createTidalClient } from '@tidal/core';
import { loadConfig } from '../config.js';
import { runImportList } from '../jobs/import-list.js';
import { progressLine } from '../progress.js';
import { createEnvTokenStore } from '../token-store.js';

const SOURCE_FILE = 'beatport_pending.txt';

const main = async (): Promise<void> => {
  const config = loadConfig();
  const dryRun = process.argv.includes('--dry-run');

  const tidal = createTidalClient({
    clientId: config.tidal.clientId,
    clientSecret: config.tidal.clientSecret,
    tokenStore: createEnvTokenStore(process.env, config.envFile),
    limiter: new TokenBucket(),
    countryCode: config.tidal.countryCode,
    locale: config.tidal.locale,
  });

  const result = await runImportList({
    tidal,
    playlistId: config.playlistId,
    sourceFile: SOURCE_FILE,
    dryRun,
    onLog: (message) => console.log(message),
    onProgress: (done, total) => progressLine(done, total),
  });

  if (dryRun) {
    console.log('DRY RUN: playlist and source file were not modified.');
  } else {
    console.log(`\nAdded ${result.added} track(s); ${result.alreadyPresent} already present.`);
  }
};

main().catch((error: unknown) => {
  console.error(`\nFailed: ${(error as Error).message}`);
  process.exitCode = 1;
});
