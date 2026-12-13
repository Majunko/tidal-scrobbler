import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { normalizeStorageBackend, type PostgresSsl, type StorageBackend } from '@tidal/core';

export type DatabaseSsl = 'require' | 'verify-full' | 'disable';

export interface WebConfig {
  demoMode: boolean;
  authPassword: string | null;
  setupToken: string | null;
  beatportClientId: string | null;
  origin: string;
  /** Exact redirect URI registered in the Tidal developer dashboard. */
  tidalRedirectUri: string;
  dataDir: string;
  databasePath: string;
  dbBackend: StorageBackend;
  databaseUrl: string | null;
  databaseSsl: PostgresSsl | undefined;
  /** Original string form, useful to re-render the setup form. */
  databaseSslSetting: DatabaseSsl | null;
  /** Where `dbBackend` came from; used to detect a brand-new install. */
  backendSource: 'env' | 'bootstrap' | 'default';
  bootstrapPath: string;
}

/** Written by the first-run/settings UI when the admin picks a backend. */
export interface StorageBootstrap {
  backend?: string;
  databaseUrl?: string;
  ssl?: DatabaseSsl;
}

const readBootstrap = (path: string): StorageBootstrap | null => {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as StorageBootstrap;
  } catch {
    return null;
  }
};

const mapSsl = (value?: string): PostgresSsl | undefined => {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'require':
      return { rejectUnauthorized: false };
    case 'verify-full':
    case 'true':
      return true;
    case 'disable':
    case 'false':
      return false;
    default:
      return undefined;
  }
};

export const resolveDatabaseSsl = (value?: string): PostgresSsl | undefined => mapSsl(value);

/** Persist the backend chosen on the first-run screen (mode 600, gitignored). */
export const saveStorageBootstrap = (path: string, data: StorageBootstrap): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  // `mode` only applies when the file is created; enforce it on updates too.
  chmodSync(path, 0o600);
};

/**
 * Read runtime configuration from `process.env`, then from the persisted
 * `data/bootstrap.json` written by the setup wizard.
 *
 * Precedence: environment > bootstrap file > sqlite. This lets Docker/ops pin
 * a backend with `DB_BACKEND` while a self-hosted admin can choose one from the
 * first-run screen.
 *
 * Deliberately not using SvelteKit's env module: this file is server-only and
 * `process.env` behaves the same in dev, in `adapter-node` and in Docker, with
 * no build-time inlining. SvelteKit 3 also replaced `$env/dynamic/private`
 * with `$app/env/private`, so this keeps the config layer framework-agnostic.
 */
export const loadWebConfig = (env: NodeJS.ProcessEnv = process.env): WebConfig => {
  const dataDir = env.DATA_DIR || './data';
  const bootstrapPath = env.DB_BOOTSTRAP_FILE || join(dataDir, 'bootstrap.json');
  const bootstrap = readBootstrap(bootstrapPath);

  const envBackend = env.DB_BACKEND?.trim();
  const bootstrapBackend = typeof bootstrap?.backend === 'string' ? bootstrap.backend.trim() : '';
  const rawBackend = envBackend || bootstrapBackend;
  const dbBackend = normalizeStorageBackend(rawBackend);

  const bootstrapUrl =
    typeof bootstrap?.databaseUrl === 'string' ? bootstrap.databaseUrl.trim() : '';
  const databaseUrl =
    env.DATABASE_URL?.trim() || env.SUPABASE_DB_URL?.trim() || bootstrapUrl || null;

  const bootstrapSsl = typeof bootstrap?.ssl === 'string' ? bootstrap.ssl.trim() : '';
  const sslValue = env.DATABASE_SSL?.trim() || bootstrapSsl || '';
  const sslSetting: DatabaseSsl | null =
    sslValue === 'require' || sslValue === 'verify-full' || sslValue === 'disable'
      ? sslValue
      : null;

  const origin = env.ORIGIN || 'http://localhost:3000';
  const tidalRedirectUri =
    env.TIDAL_REDIRECT_URI?.trim() || `${origin.replace(/\/$/, '')}/callback`;

  return {
    demoMode: env.DEMO_MODE === 'seeded',
    authPassword: env.AUTH_PASSWORD ? env.AUTH_PASSWORD : null,
    setupToken: env.SETUP_TOKEN ? env.SETUP_TOKEN : null,
    beatportClientId: env.BEATPORT_API_CLIENT_ID ? env.BEATPORT_API_CLIENT_ID : null,
    origin,
    tidalRedirectUri,
    dataDir,
    databasePath: env.SCROBBLE_DATABASE_NAME || join(dataDir, 'scrobbles.db'),
    dbBackend,
    databaseUrl,
    databaseSsl: mapSsl(sslSetting ?? undefined),
    databaseSslSetting: sslSetting,
    backendSource: envBackend ? 'env' : bootstrapBackend ? 'bootstrap' : 'default',
    bootstrapPath,
  };
};
