import { describe, expect, it } from 'vitest';
import { loadConfig, loadTidalCredentials } from '../src/config.js';

const baseEnv = {
  TIDAL_CLIENT_ID: 'cid',
  TIDAL_CLIENT_SECRET: 'secret',
  TIDAL_PLAYLIST_ID: 'playlist',
  SCROBBLE_DATABASE_NAME: 'scrobbles.db',
  LASTFM_USERNAME: 'user',
  LASTFM_API_KEY: 'key',
};

describe('loadConfig', () => {
  it('builds a config from the environment', () => {
    const config = loadConfig(baseEnv);
    expect(config.source).toBe('lastfm');
    expect(config.tidal.countryCode).toBe('US');
    expect(config.redirectUri).toBe('http://localhost:3000/callback');
    expect(config.databasePath).toBe('scrobbles.db');
  });

  it('prefers ListenBrainz when both sources are configured', () => {
    const config = loadConfig({ ...baseEnv, LISTENBRAINZ_USERNAME: 'lb' });
    expect(config.source).toBe('listenbrainz');
    expect(config.listenbrainz).toEqual({ username: 'lb', token: null });
  });

  it('reports every missing required variable at once', () => {
    expect(() => loadConfig({})).toThrow(
      /TIDAL_CLIENT_ID, TIDAL_CLIENT_SECRET, TIDAL_PLAYLIST_ID, SCROBBLE_DATABASE_NAME/,
    );
  });

  it('requires a history source', () => {
    const { LASTFM_USERNAME: _username, LASTFM_API_KEY: _apiKey, ...rest } = baseEnv;
    expect(() => loadConfig(rest)).toThrow(
      /LASTFM_USERNAME\/LASTFM_API_KEY or LISTENBRAINZ_USERNAME/,
    );
  });

  it('leaves Beatport optional', () => {
    expect(loadConfig(baseEnv).beatport).toBeNull();
    expect(
      loadConfig({ ...baseEnv, BEATPORT_USERNAME: 'u', BEATPORT_PASSWORD: 'p' }).beatport,
    ).toEqual({ username: 'u', password: 'p' });
  });
});

describe('loadTidalCredentials', () => {
  it('only requires the client credentials', () => {
    const credentials = loadTidalCredentials({ TIDAL_CLIENT_ID: 'c', TIDAL_CLIENT_SECRET: 's' });
    expect(credentials.clientId).toBe('c');
    expect(credentials.envFile).toBe('.env');
  });

  it('fails clearly when credentials are missing', () => {
    expect(() => loadTidalCredentials({})).toThrow(/Missing environment variables/);
  });
});
