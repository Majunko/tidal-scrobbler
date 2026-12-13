import { join } from 'node:path';

export interface WebConfig {
  demoMode: boolean;
  authPassword: string | null;
  setupToken: string | null;
  beatportClientId: string | null;
  origin: string;
  dataDir: string;
  databasePath: string;
}

/**
 * Read runtime configuration from `process.env`.
 *
 * Deliberately not using SvelteKit's env module: this file is server-only and
 * `process.env` behaves the same in dev, in `adapter-node` and in Docker, with
 * no build-time inlining. SvelteKit 3 also replaced `$env/dynamic/private`
 * with `$app/env/private`, so this keeps the config layer framework-agnostic.
 */
export const loadWebConfig = (env: NodeJS.ProcessEnv = process.env): WebConfig => {
  const dataDir = env.DATA_DIR || './data';
  return {
    demoMode: env.DEMO_MODE === 'seeded',
    authPassword: env.AUTH_PASSWORD ? env.AUTH_PASSWORD : null,
    setupToken: env.SETUP_TOKEN ? env.SETUP_TOKEN : null,
    beatportClientId: env.BEATPORT_API_CLIENT_ID ? env.BEATPORT_API_CLIENT_ID : null,
    origin: env.ORIGIN || 'http://localhost:3000',
    dataDir,
    databasePath: env.SCROBBLE_DATABASE_NAME || join(dataDir, 'scrobbles.db'),
  };
};
