import { redirect } from '@sveltejs/kit';
import { buildAuthorizeUrl, createPkcePair, createState } from '@tidal/core';
import {
  createSettingsContext,
  getTidalCredentials,
  loadOnboardingState,
  saveOAuthPending,
} from '../../../lib/server/settings';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const ctx = await createSettingsContext();
  const credentials = await getTidalCredentials(ctx);
  if (!credentials) throw redirect(303, '/setup');

  const { redirectUri } = await loadOnboardingState(ctx);
  const { verifier, challenge } = createPkcePair();
  const state = createState();

  await saveOAuthPending(ctx, verifier, state);

  throw redirect(
    302,
    buildAuthorizeUrl({
      clientId: credentials.clientId,
      redirectUri,
      state,
      codeChallenge: challenge,
    }),
    // SvelteKit 3 requires external redirects to be declared explicitly.
    { external: true },
  );
};
