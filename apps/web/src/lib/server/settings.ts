import {
  createSecretBox,
  createTidalClient,
  loadOrCreateKey,
  type HistorySourceConfig,
  type SecretBox,
  type Storage,
  type TidalPort,
  type TidalTokens,
} from '@tidal/core';
import { join } from 'node:path';
import { loadWebConfig } from './config';
import { getLiveStorage } from './database';
import { tidalLimiter } from './limiter';

export type HistorySource = 'lastfm' | 'listenbrainz';

export interface SettingsContext {
  storage: Storage;
  box: SecretBox;
}

const CONFIG = {
  clientId: 'tidal_client_id',
  playlistId: 'playlist_id',
  playlistName: 'playlist_name',
  source: 'source',
  countryCode: 'country_code',
  locale: 'locale',
  onboarding: 'onboarding_done',
  lastfmUsername: 'lastfm_username',
  listenbrainzUsername: 'listenbrainz_username',
} as const;

const SECRET = {
  clientSecret: 'tidal_client_secret',
  tidalTokens: 'tidal_tokens',
  lastfmApiKey: 'lastfm_api_key',
  listenbrainzToken: 'listenbrainz_token',
  oauthVerifier: 'oauth_verifier',
  oauthState: 'oauth_state',
} as const;

/** Build the context for a real deployment (SQLite + key from the data dir). */
export const createSettingsContext = async (): Promise<SettingsContext> => {
  const config = loadWebConfig();
  const storage = await getLiveStorage();
  return {
    storage,
    box: createSecretBox(loadOrCreateKey(join(config.dataDir, 'secret.key'))),
  };
};

/** Build a context from explicit dependencies (tests). */
export const createSettingsContextFor = (storage: Storage, box: SecretBox): SettingsContext => ({
  storage,
  box,
});

export const readSecret = async (
  { storage, box }: SettingsContext,
  key: string,
): Promise<string | null> => {
  const sealed = await storage.getSecret(key);
  if (!sealed) return null;
  try {
    return box.decrypt(sealed);
  } catch {
    // A key rotation makes old values unreadable; treat them as absent.
    return null;
  }
};

export const writeSecret = async (
  { storage, box }: SettingsContext,
  key: string,
  value: string,
): Promise<void> => {
  await storage.setSecret(key, box.encrypt(value));
};

export interface OnboardingState {
  hasCredentials: boolean;
  connected: boolean;
  playlistId: string | null;
  playlistName: string | null;
  source: HistorySource | null;
  done: boolean;
  redirectUri: string;
}

export const loadOnboardingState = async (ctx: SettingsContext): Promise<OnboardingState> => {
  const config = loadWebConfig();
  const clientId = await ctx.storage.getConfig(CONFIG.clientId);
  const clientSecret = await readSecret(ctx, SECRET.clientSecret);

  return {
    hasCredentials: Boolean(clientId && clientSecret),
    connected: Boolean(await readSecret(ctx, SECRET.tidalTokens)),
    playlistId: await ctx.storage.getConfig(CONFIG.playlistId),
    playlistName: await ctx.storage.getConfig(CONFIG.playlistName),
    source: (await ctx.storage.getConfig(CONFIG.source)) as HistorySource | null,
    done: (await ctx.storage.getConfig(CONFIG.onboarding)) === 'true',
    redirectUri: `${config.origin}/callback`,
  };
};

export const saveTidalCredentials = async (
  ctx: SettingsContext,
  clientId: string,
  clientSecret: string,
): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.clientId, clientId);
  await writeSecret(ctx, SECRET.clientSecret, clientSecret);
};

export const getTidalCredentials = async (
  ctx: SettingsContext,
): Promise<{ clientId: string; clientSecret: string } | null> => {
  const clientId = await ctx.storage.getConfig(CONFIG.clientId);
  const clientSecret = await readSecret(ctx, SECRET.clientSecret);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
};

export const saveOAuthPending = async (
  ctx: SettingsContext,
  verifier: string,
  state: string,
): Promise<void> => {
  await writeSecret(ctx, SECRET.oauthVerifier, verifier);
  await writeSecret(ctx, SECRET.oauthState, state);
};

export const readOAuthPending = async (
  ctx: SettingsContext,
): Promise<{ verifier: string; state: string } | null> => {
  const verifier = await readSecret(ctx, SECRET.oauthVerifier);
  const state = await readSecret(ctx, SECRET.oauthState);
  if (!verifier || !state) return null;
  return { verifier, state };
};

export const clearOAuthPending = async (ctx: SettingsContext): Promise<void> => {
  await ctx.storage.deleteSecret(SECRET.oauthVerifier);
  await ctx.storage.deleteSecret(SECRET.oauthState);
};

export const saveTidalTokens = async (ctx: SettingsContext, tokens: TidalTokens): Promise<void> => {
  await writeSecret(ctx, SECRET.tidalTokens, JSON.stringify(tokens));
};

export const readTidalTokens = async (ctx: SettingsContext): Promise<TidalTokens | null> => {
  const raw = await readSecret(ctx, SECRET.tidalTokens);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TidalTokens>;
    if (!parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? '',
      expiresAt: parsed.expiresAt ?? null,
    };
  } catch {
    return null;
  }
};

export const savePlaylist = async (
  ctx: SettingsContext,
  id: string,
  name: string,
): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.playlistId, id);
  await ctx.storage.setConfig(CONFIG.playlistName, name);
};

export const saveHistorySource = async (
  ctx: SettingsContext,
  source: HistorySource,
  options: { username: string; secret?: string },
): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.source, source);

  if (source === 'lastfm') {
    await ctx.storage.setConfig(CONFIG.lastfmUsername, options.username);
    await ctx.storage.setConfig(CONFIG.listenbrainzUsername, '');
    await ctx.storage.deleteSecret(SECRET.listenbrainzToken);
    if (options.secret) await writeSecret(ctx, SECRET.lastfmApiKey, options.secret);
  } else {
    await ctx.storage.setConfig(CONFIG.listenbrainzUsername, options.username);
    await ctx.storage.setConfig(CONFIG.lastfmUsername, '');
    await ctx.storage.deleteSecret(SECRET.lastfmApiKey);
    if (options.secret) await writeSecret(ctx, SECRET.listenbrainzToken, options.secret);
  }
};

export const completeOnboarding = async (ctx: SettingsContext): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.onboarding, 'true');
};

export const loadHistoryConfig = async (
  ctx: SettingsContext,
): Promise<HistorySourceConfig | null> => {
  const source = await ctx.storage.getConfig(CONFIG.source);

  if (source === 'listenbrainz') {
    const username = await ctx.storage.getConfig(CONFIG.listenbrainzUsername);
    if (!username) return null;
    return {
      source: 'listenbrainz',
      username,
      token: await readSecret(ctx, SECRET.listenbrainzToken),
    };
  }

  if (source === 'lastfm') {
    const username = await ctx.storage.getConfig(CONFIG.lastfmUsername);
    const apiKey = await readSecret(ctx, SECRET.lastfmApiKey);
    if (!username || !apiKey) return null;
    return { source: 'lastfm', username, apiKey };
  }

  return null;
};

/** Tidal client wired to the stored, encrypted credentials and tokens. */
export const createTidalClientFor = async (ctx: SettingsContext): Promise<TidalPort | null> => {
  const credentials = await getTidalCredentials(ctx);
  if (!credentials) return null;

  const countryCode = (await ctx.storage.getConfig(CONFIG.countryCode)) ?? 'US';
  const locale = (await ctx.storage.getConfig(CONFIG.locale)) ?? 'en-US';

  return createTidalClient({
    clientId: credentials.clientId,
    clientSecret: credentials.clientSecret,
    countryCode,
    locale,
    limiter: tidalLimiter,
    tokenStore: {
      get: () => readTidalTokens(ctx),
      save: (tokens) => saveTidalTokens(ctx, tokens),
    },
  });
};
