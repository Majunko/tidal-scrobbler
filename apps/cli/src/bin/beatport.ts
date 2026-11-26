import { createSqliteStorage } from '@tidal/core';
import { loadConfig } from '../config.js';
import { runBeatportPipeline } from '../beatport/pipeline.js';

const main = async (): Promise<void> => {
  const config = loadConfig();
  const storage = createSqliteStorage({ path: config.databasePath });
  await storage.connect();
  await storage.ensureSchema();

  await runBeatportPipeline(storage);
  await storage.close();
};

main().catch((error: unknown) => {
  console.error(`\nFailed: ${(error as Error).message}`);
  process.exitCode = 1;
});
