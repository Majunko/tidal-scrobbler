import {
  DEFAULT_BEATPORT_URLS,
  createBeatportClient,
  formatBeatportUrls,
  parseBeatportUrls,
  type BeatportClient,
  type BeatportToken,
} from '@tidal/core';
import { loadWebConfig } from './config';
import { readSecret, writeSecret, type SettingsContext } from './settings';

const CONFIG = {
  username: 'beatport_username',
  urls: 'beatport_urls',
} as const;

const SECRET = {
  password: 'beatport_password',
  tokens: 'beatport_tokens',
} as const;

export interface BeatportCredentials {
  username: string;
  password: string;
}

/** Genre URLs saved from the Beatport page, or the CLI default. */
export const loadBeatportUrls = async (ctx: SettingsContext): Promise<string[]> => {
  const raw = await ctx.storage.getConfig(CONFIG.urls);
  if (!raw) return DEFAULT_BEATPORT_URLS;

  const parsed = parseBeatportUrls(raw);
  return parsed.urls.length ? parsed.urls : DEFAULT_BEATPORT_URLS;
};

export const saveBeatportUrls = async (ctx: SettingsContext, urls: string[]): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.urls, formatBeatportUrls(urls));
};

export const getBeatportCredentials = async (
  ctx: SettingsContext,
): Promise<BeatportCredentials | null> => {
  const username = await ctx.storage.getConfig(CONFIG.username);
  const password = await readSecret(ctx, SECRET.password);
  if (!username || !password) return null;
  return { username, password };
};

/** Save the Beatport login. Old tokens belong to the previous account. */
export const saveBeatportCredentials = async (
  ctx: SettingsContext,
  username: string,
  password: string,
): Promise<void> => {
  await ctx.storage.setConfig(CONFIG.username, username);
  await writeSecret(ctx, SECRET.password, password);
  await ctx.storage.deleteSecret(SECRET.tokens);
};

export const readBeatportTokens = async (ctx: SettingsContext): Promise<BeatportToken | null> => {
  const raw = await readSecret(ctx, SECRET.tokens);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BeatportToken>;
    if (!parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt ?? null,
    };
  } catch {
    return null;
  }
};

export const saveBeatportTokens = async (
  ctx: SettingsContext,
  token: BeatportToken,
): Promise<void> => {
  await writeSecret(ctx, SECRET.tokens, JSON.stringify(token));
};

/** Beatport client backed by the stored, encrypted login and token. */
export const createBeatportClientFor = async (
  ctx: SettingsContext,
): Promise<BeatportClient | null> => {
  const credentials = await getBeatportCredentials(ctx);
  if (!credentials) return null;

  return createBeatportClient({
    username: credentials.username,
    password: credentials.password,
    clientId: loadWebConfig().beatportClientId,
    tokenStore: {
      get: () => readBeatportTokens(ctx),
      save: (token) => saveBeatportTokens(ctx, token),
      clear: () => ctx.storage.deleteSecret(SECRET.tokens),
    },
  });
};
