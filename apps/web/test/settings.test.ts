import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSecretBox, createSqliteStorage, type Storage } from '@tidal/core';
import {
  clearOAuthPending,
  completeOnboarding,
  createSettingsContextFor,
  createTidalClientFor,
  getTidalCredentials,
  loadOnboardingState,
  readOAuthPending,
  readTidalTokens,
  saveHistorySource,
  saveOAuthPending,
  savePlaylist,
  saveTidalCredentials,
  saveTidalTokens,
  type SettingsContext,
} from '../src/lib/server/settings';

let storage: Storage;
let ctx: SettingsContext;

beforeEach(async () => {
  storage = createSqliteStorage({ path: ':memory:' });
  await storage.connect();
  await storage.ensureSchema();
  ctx = createSettingsContextFor(storage, createSecretBox(randomBytes(32)));
});

afterEach(async () => {
  await storage.close();
});

describe('onboarding state', () => {
  it('starts empty', async () => {
    const state = await loadOnboardingState(ctx);
    expect(state).toMatchObject({
      hasCredentials: false,
      connected: false,
      playlistId: null,
      source: null,
      done: false,
    });
    expect(state.redirectUri).toMatch(/\/callback$/);
  });

  it('reports credentials after saving them', async () => {
    await saveTidalCredentials(ctx, 'client-1', 'super-secret');
    const state = await loadOnboardingState(ctx);

    expect(state.hasCredentials).toBe(true);
    expect(state.connected).toBe(false);
  });
});

describe('tidal credentials', () => {
  it('round-trips encrypted credentials', async () => {
    await saveTidalCredentials(ctx, 'client-1', 'super-secret');
    expect(await getTidalCredentials(ctx)).toEqual({
      clientId: 'client-1',
      clientSecret: 'super-secret',
    });
  });

  it('never stores the secret in plaintext', async () => {
    await saveTidalCredentials(ctx, 'client-1', 'super-secret');
    const stored = await storage.getSecret('tidal_client_secret');
    expect(stored).toMatch(/^v1\./);
    expect(stored).not.toContain('super-secret');
  });

  it('returns null when the box cannot decrypt (key rotated)', async () => {
    await saveTidalCredentials(ctx, 'client-1', 'super-secret');
    const otherBox = createSecretBox(randomBytes(32));
    expect(await getTidalCredentials(createSettingsContextFor(storage, otherBox))).toBeNull();
  });
});

describe('tidal tokens', () => {
  it('returns null before connecting', async () => {
    expect(await readTidalTokens(ctx)).toBeNull();
  });

  it('round-trips tokens', async () => {
    await saveTidalTokens(ctx, { accessToken: 'a', refreshToken: 'r', expiresAt: 123 });
    expect(await readTidalTokens(ctx)).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: 123,
    });
  });
});

describe('oauth pending state', () => {
  it('stores and clears the verifier and state', async () => {
    await saveOAuthPending(ctx, 'verifier-1', 'state-1');
    expect(await readOAuthPending(ctx)).toEqual({ verifier: 'verifier-1', state: 'state-1' });

    await clearOAuthPending(ctx);
    expect(await readOAuthPending(ctx)).toBeNull();
  });

  it('does not leak the verifier into config', async () => {
    await saveOAuthPending(ctx, 'verifier-1', 'state-1');
    expect(await storage.getAllConfig()).toEqual({});
  });
});

describe('playlist and history source', () => {
  it('saves the playlist', async () => {
    await savePlaylist(ctx, 'playlist-1', 'Techno 2026');
    const state = await loadOnboardingState(ctx);
    expect(state.playlistId).toBe('playlist-1');
    expect(state.playlistName).toBe('Techno 2026');
  });

  it('saves a Last.fm source and clears the other one', async () => {
    await saveHistorySource(ctx, 'lastfm', { username: 'me', secret: 'api-key' });
    expect((await loadOnboardingState(ctx)).source).toBe('lastfm');
    expect(await storage.getConfig('lastfm_username')).toBe('me');
    expect(await storage.getSecret('lastfm_api_key')).toMatch(/^v1\./);
  });

  it('switches to ListenBrainz and removes the Last.fm key', async () => {
    await saveHistorySource(ctx, 'lastfm', { username: 'me', secret: 'api-key' });
    await saveHistorySource(ctx, 'listenbrainz', { username: 'lb', secret: 'token' });

    expect((await loadOnboardingState(ctx)).source).toBe('listenbrainz');
    expect(await storage.getConfig('lastfm_username')).toBe('');
    expect(await storage.getSecret('lastfm_api_key')).toBeNull();
    expect(await storage.getSecret('listenbrainz_token')).toMatch(/^v1\./);
  });

  it('marks onboarding as done', async () => {
    await completeOnboarding(ctx);
    expect((await loadOnboardingState(ctx)).done).toBe(true);
  });
});

describe('createTidalClientFor', () => {
  it('returns null without credentials', async () => {
    expect(await createTidalClientFor(ctx)).toBeNull();
  });

  it('builds a client once credentials exist', async () => {
    await saveTidalCredentials(ctx, 'client-1', 'secret');
    const tidal = await createTidalClientFor(ctx);
    expect(tidal).not.toBeNull();
    expect(tidal?.getRequestCount()).toBe(0);
  });
});
