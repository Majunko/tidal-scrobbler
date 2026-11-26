import { buildDemoDataset, type DemoDataset } from '../fixtures/demo.js';
import type { NewImportItem, Storage } from './types.js';

export interface SeedResult {
  tracks: number;
  inserted: number;
  cursors: number;
  configKeys: number;
  review: number;
}

/**
 * Write a dataset into a storage backend. Idempotent: tracks deduplicate on
 * their normalized key, cursors and config are upserted.
 */
export const seedStorage = async (
  storage: Storage,
  dataset: DemoDataset = buildDemoDataset(),
): Promise<SeedResult> => {
  await storage.connect();
  await storage.ensureSchema();

  const inserted = await storage.upsertTracks(dataset.tracks);

  for (const cursor of dataset.cursors) {
    await storage.setImportCursor(cursor.source, cursor.epoch);
  }

  for (const [key, value] of Object.entries(dataset.config)) {
    await storage.setConfig(key, value);
  }

  const reviewItems: NewImportItem[] = dataset.review.map((item) => ({
    line: item.line,
    status: 'review',
    candidates: JSON.stringify(item.candidates),
  }));
  await storage.clearImportBatch('demo');
  const review = await storage.insertImportItems('demo', reviewItems);

  return {
    tracks: dataset.tracks.length,
    inserted,
    cursors: dataset.cursors.length,
    configKeys: Object.keys(dataset.config).length,
    review,
  };
};
