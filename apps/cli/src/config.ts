import { normalizeStorageBackend, type PostgresSsl, type StorageBackend } from '@tidal/core';

export type HistorySource = 'listenbrainz' | 'lastfm';

export interface CliConfig {
  envFile: string;
  databasePath: string;
  dbBackend: StorageBackend;
  databaseUrl: string | null;
  databaseSsl: PostgresSsl | undefined;
  playlistId: string;
  redirectUri: string;
  tidal: {
    clientId: string;
    clientSecret: string;
    countryCode: string;
    locale: string;
  };
  source: HistorySource;
  lastfm: { username: string; apiKey: string } | null;
  listenbrainz: { username: string; token: string | null } | null;
  beatport: { username: string; password: string } | null;
}

const DEFAULT_REDIRECT_URI = 'http://localhost:3000/callback';

export interface TidalCredentials {
  envFile: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Only the credentials needed for the OAuth command, before anything else is configured. */
export const loadTidalCredentials = (env: NodeJS.ProcessEnv = process.env): TidalCredentials => {
  const missing: string[] = [];
  const clientId = env.TIDAL_CLIENT_ID ?? (missing.push('TIDAL_CLIENT_ID'), '');
  const clientSecret = env.TIDAL_CLIENT_SECRET ?? (missing.push('TIDAL_CLIENT_SECRET'), '');
  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }
  return {
    envFile: env.ENV_FILE ?? '.env',
    clientId,
    clientSecret,
    redirectUri: env.TIDAL_REDIRECT_URI ?? DEFAULT_REDIRECT_URI,
  };
};

/**
 * Read and validate the CLI configuration.
 *
 * Mirrors the original `checkEnvVariables`, plus the optional values the new
 * commands need. ListenBrainz wins when both history sources are configured.
 */
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): CliConfig => {
  const missing: string[] = [];
  const required = (key: string): string => {
    const value = env[key];
    if (!value) missing.push(key);
    return value ?? '';
  };

  const clientId = required('TIDAL_CLIENT_ID');
  const clientSecret = required('TIDAL_CLIENT_SECRET');
  const playlistId = required('TIDAL_PLAYLIST_ID');

  const dbBackend = normalizeStorageBackend(env.DB_BACKEND);
  const databaseUrl = env.DATABASE_URL?.trim() || env.SUPABASE_DB_URL?.trim() || null;
  const databasePath =
    dbBackend === 'sqlite'
      ? required('SCROBBLE_DATABASE_NAME')
      : (env.SCROBBLE_DATABASE_NAME ?? '');
  if (dbBackend === 'postgres' && !databaseUrl) {
    missing.push('DATABASE_URL/SUPABASE_DB_URL');
  }

  const databaseSsl = env.DATABASE_SSL?.trim().toLowerCase();

  const lastfm =
    env.LASTFM_USERNAME && env.LASTFM_API_KEY
      ? { username: env.LASTFM_USERNAME, apiKey: env.LASTFM_API_KEY }
      : null;
  const listenbrainz = env.LISTENBRAINZ_USERNAME
    ? { username: env.LISTENBRAINZ_USERNAME, token: env.LISTENBRAINZ_API_TOKEN ?? null }
    : null;

  if (!lastfm && !listenbrainz) {
    missing.push('LASTFM_USERNAME/LASTFM_API_KEY or LISTENBRAINZ_USERNAME');
  }

  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  return {
    envFile: env.ENV_FILE ?? '.env',
    databasePath,
    dbBackend,
    databaseUrl,
    databaseSsl:
      databaseSsl === 'require'
        ? { rejectUnauthorized: false }
        : databaseSsl === 'verify-full' || databaseSsl === 'true'
          ? true
          : databaseSsl === 'disable' || databaseSsl === 'false'
            ? false
            : undefined,
    playlistId,
    redirectUri: env.TIDAL_REDIRECT_URI ?? DEFAULT_REDIRECT_URI,
    tidal: {
      clientId,
      clientSecret,
      countryCode: env.TIDAL_COUNTRY_CODE ?? 'US',
      locale: env.TIDAL_LOCALE ?? 'en-US',
    },
    source: listenbrainz ? 'listenbrainz' : 'lastfm',
    lastfm,
    listenbrainz,
    beatport:
      env.BEATPORT_USERNAME && env.BEATPORT_PASSWORD
        ? { username: env.BEATPORT_USERNAME, password: env.BEATPORT_PASSWORD }
        : null,
  };
};
