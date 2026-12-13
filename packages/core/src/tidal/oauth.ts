import { createHash, randomBytes } from 'node:crypto';
import { TidalApiError } from './errors.js';
import type { TidalTokens } from './types.js';

export const DEFAULT_AUTHORIZE_URL = 'https://login.tidal.com/authorize';
export const DEFAULT_TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';

/** Minimum scopes the app actually uses. Tidal asks you to request no more. */
export const DEFAULT_SCOPES = ['playlists.read', 'playlists.write'];

export interface PkcePair {
  verifier: string;
  challenge: string;
}

type RandomSource = (size: number) => Buffer;

const base64Url = (buffer: Buffer): string =>
  buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * PKCE S256 pair. The challenge is the SHA-256 of the *verifier string*, which
 * is what the token endpoint expects.
 */
export const createPkcePair = (random: RandomSource = randomBytes): PkcePair => {
  const verifier = base64Url(random(32));
  const challenge = base64Url(createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
};

/** Opaque value to bind the callback to the browser that started the flow. */
export const createState = (random: RandomSource = randomBytes): string => base64Url(random(16));

export interface AuthorizeUrlInput {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scopes?: string[];
  lang?: string;
  geo?: string;
  authorizeUrl?: string;
}

export const buildAuthorizeUrl = ({
  clientId,
  redirectUri,
  state,
  codeChallenge,
  scopes = DEFAULT_SCOPES,
  lang = 'en',
  geo = 'US',
  authorizeUrl = DEFAULT_AUTHORIZE_URL,
}: AuthorizeUrlInput): string => {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    lang,
    geo,
  });
  return `${authorizeUrl}?${params.toString()}`;
};

interface TokenEndpointConfig {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
  tokenUrl?: string;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

const postToken = async (
  form: URLSearchParams,
  { clientId, clientSecret, fetchImpl = fetch, tokenUrl = DEFAULT_TOKEN_URL }: TokenEndpointConfig,
): Promise<TidalTokens> => {
  const response = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const suffix = detail ? `: ${detail.slice(0, 200)}` : '';
    throw new TidalApiError(
      `token request failed (HTTP ${response.status})${suffix}`,
      response.status,
    );
  }

  const data = (await response.json()) as TokenResponse;
  if (!data.access_token) {
    throw new TidalApiError('token response missing access_token', response.status);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    expiresAt:
      typeof data.expires_in === 'number' ? Math.floor(Date.now() / 1000) + data.expires_in : null,
  };
};

export interface ExchangeCodeInput extends TokenEndpointConfig {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

export const exchangeAuthorizationCode = async ({
  code,
  codeVerifier,
  redirectUri,
  ...config
}: ExchangeCodeInput): Promise<TidalTokens> =>
  postToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
    config,
  );

export interface RefreshTokenInput extends TokenEndpointConfig {
  refreshToken: string;
}

export const refreshAccessToken = async ({
  refreshToken,
  ...config
}: RefreshTokenInput): Promise<TidalTokens> => {
  const next = await postToken(
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    config,
  );
  // Tidal only issues a refresh token on the code/device grant. A refresh
  // response normally omits it, so keep the one we already have instead of
  // wiping it and locking the user out on the next expiry.
  return next.refreshToken ? next : { ...next, refreshToken };
};
