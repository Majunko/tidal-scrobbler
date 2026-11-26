import type { TidalTokens, TokenStore } from '@tidal/core';
import { updateEnvVariable } from './env-file.js';

/**
 * Token store backed by `.env`, preserving the original CLI behaviour where
 * refreshed tokens are written next to the client credentials.
 */
export const createEnvTokenStore = (
  env: NodeJS.ProcessEnv = process.env,
  filePath = '.env',
): TokenStore => {
  let tokens: TidalTokens | null = env.TIDAL_ACCESS_TOKEN
    ? {
        accessToken: env.TIDAL_ACCESS_TOKEN,
        refreshToken: env.TIDAL_REFRESH_TOKEN ?? '',
        expiresAt: null,
      }
    : null;

  return {
    get: () => tokens,
    save: (next) => {
      tokens = next;
      updateEnvVariable('TIDAL_ACCESS_TOKEN', next.accessToken, filePath);
      if (next.refreshToken) {
        updateEnvVariable('TIDAL_REFRESH_TOKEN', next.refreshToken, filePath);
      }
    },
  };
};
