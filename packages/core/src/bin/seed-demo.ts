import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createSqliteStorage } from '../storage/sqlite.js';
import { seedStorage } from '../storage/seed.js';

const target = resolve(process.env.DEMO_DB ?? 'data/demo.db');
mkdirSync(dirname(target), { recursive: true });

const storage = createSqliteStorage({ path: target });
const result = await seedStorage(storage);
await storage.close();

console.log(`Demo database written to ${target}`);
console.log(`  tracks:  ${result.inserted} inserted / ${result.tracks} generated`);
console.log(`  cursors: ${result.cursors}`);
console.log(`  config:  ${result.configKeys} keys`);
