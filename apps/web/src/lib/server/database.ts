import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  buildDemoDataset,
  createSqliteStorage,
  seedStorage,
  type DemoDataset,
  type Storage,
} from '@tidal/core';
import { loadWebConfig } from './config';

let live: Promise<Storage> | null = null;
let demo: Promise<{ storage: Storage; dataset: DemoDataset }> | null = null;

/** Storage for a real deployment (SQLite on the data volume). */
export const getLiveStorage = (): Promise<Storage> => {
  if (!live) {
    const config = loadWebConfig();
    const storage = createSqliteStorage({ path: config.databasePath });
    live = (async () => {
      mkdirSync(dirname(config.databasePath), { recursive: true });
      await storage.connect();
      await storage.ensureSchema();
      return storage;
    })();
  }
  return live;
};

/**
 * Storage for the seeded demo: an in-memory SQLite database filled with
 * `buildDemoDataset()`. Nothing touches the real data volume.
 */
export const getDemoContext = (): Promise<{ storage: Storage; dataset: DemoDataset }> => {
  if (!demo) {
    demo = (async () => {
      const dataset = buildDemoDataset();
      const storage = createSqliteStorage({ path: ':memory:' });
      await seedStorage(storage, dataset);
      return { storage, dataset };
    })();
  }
  return demo;
};

/** Throw away the demo database so the next run starts from a clean playlist. */
export const resetDemoContext = async (): Promise<void> => {
  if (!demo) return;
  const { storage } = await demo;
  await storage.close();
  demo = null;
};
