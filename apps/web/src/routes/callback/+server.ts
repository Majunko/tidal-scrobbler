import { error, redirect } from '@sveltejs/kit';
import { exchangeAuthorizationCode, timingSafeEqualString } from '@tidal/core';
import {
  clearOAuthPending,
  createSettingsContext,
  getTidalCredentials,
  loadOnboardingState,
  readOAuthPending,
  saveTidalTokens,
} from '../../lib/server/settings';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) throw error(400, 'Missing authorization code or state.');

  const ctx = await createSettingsContext();
  const pending = await readOAuthPending(ctx);
  if (!pending || !timingSafeEqualString(state, pending.state)) {
    throw error(400, 'Invalid OAuth state. Start the connection again from /setup.');
  }

  const credentials = await getTidalCredentials(ctx);
  if (!credentials) throw error(400, 'Tidal credentials are not configured.');

  const { redirectUri } = await loadOnboardingState(ctx);

  try {
    const tokens = await exchangeAuthorizationCode({
      clientId: credentials.clientId,
      clientSecret: credentials.clientSecret,
      code,
      codeVerifier: pending.verifier,
      redirectUri,
    });

    await saveTidalTokens(ctx, tokens);
  } finally {
    await clearOAuthPending(ctx);
  }

  throw redirect(303, '/setup/playlist');
};
