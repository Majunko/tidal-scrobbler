import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  buildDemoDataset,
  createSqliteStorage,
  createStorage,
  seedStorage,
  type DemoDataset,
  type Storage,
} from '@tidal/core';
import { loadWebConfig } from './config';

let live: Promise<Storage> | null = null;
let demo: Promise<{ storage: Storage; dataset: DemoDataset }> | null = null;

/** Storage for a real deployment (SQLite on the data volume or Postgres). */
export const getLiveStorage = (): Promise<Storage> => {
  if (!live) {
    const config = loadWebConfig();
    live = (async () => {
      const storage = createStorage({
        backend: config.dbBackend,
        sqlitePath: config.databasePath,
        databaseUrl: config.databaseUrl,
        ssl: config.databaseSsl,
      });
      if (config.dbBackend === 'sqlite') {
        mkdirSync(dirname(config.databasePath), { recursive: true });
      }
      await storage.connect();
      await storage.ensureSchema();
      return storage;
    })().catch((error) => {
      // Do not cache a rejected promise: the first-run screen may fix the
      // configuration and retry without restarting the process.
      live = null;
      throw error;
    });
  }
  return live;
};

/** Drop the cached connection so the next call picks up a new backend. */
export const resetLiveStorage = async (): Promise<void> => {
  const current = live;
  live = null;
  if (!current) return;
  try {
    const storage = await current;
    await storage.close();
  } catch {
    // The connection never succeeded; there is nothing to close.
  }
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
