import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  TidalApiError,
  buildAuthorizeUrl,
  createPkcePair,
  createState,
  exchangeAuthorizationCode,
  refreshAccessToken,
} from '../src/tidal/index.js';

const base64Url = (buffer: Buffer): string =>
  buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('createPkcePair', () => {
  it('derives the challenge as base64url(sha256(verifier))', () => {
    const random = () => Buffer.alloc(32, 7);
    const { verifier, challenge } = createPkcePair(random);

    const expectedVerifier = base64Url(Buffer.alloc(32, 7));
    const expectedChallenge = base64Url(createHash('sha256').update(expectedVerifier).digest());

    expect(verifier).toBe(expectedVerifier);
    expect(challenge).toBe(expectedChallenge);
  });

  it('produces url-safe values without padding', () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('createState', () => {
  it('produces a short url-safe random value', () => {
    expect(createState()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe('buildAuthorizeUrl', () => {
  it('builds a PKCE authorization URL with the minimal scopes', () => {
    const url = new URL(
      buildAuthorizeUrl({
        clientId: 'client-1',
        redirectUri: 'http://localhost:3000/callback',
        state: 'state-1',
        codeChallenge: 'challenge-1',
      }),
    );

    expect(`${url.origin}${url.pathname}`).toBe('https://login.tidal.com/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client-1');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/callback');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-1');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('playlists.read playlists.write');
  });

  it('accepts extra scopes and a custom endpoint', () => {
    const url = new URL(
      buildAuthorizeUrl({
        clientId: 'c',
        redirectUri: 'http://localhost/cb',
        state: 's',
        codeChallenge: 'x',
        scopes: ['playlists.read'],
        authorizeUrl: 'https://example.test/auth',
      }),
    );
    expect(url.origin).toBe('https://example.test');
    expect(url.searchParams.get('scope')).toBe('playlists.read');
  });
});

describe('exchangeAuthorizationCode', () => {
  it('posts the authorization_code grant with basic auth', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return jsonResponse({ access_token: 'a', refresh_token: 'r', expires_in: 3600 });
    }) as unknown as typeof fetch;

    const tokens = await exchangeAuthorizationCode({
      clientId: 'cid',
      clientSecret: 'secret',
      code: 'code-1',
      codeVerifier: 'verifier-1',
      redirectUri: 'http://localhost:3000/callback',
      fetchImpl,
    });

    expect(tokens.accessToken).toBe('a');
    expect(tokens.refreshToken).toBe('r');
    expect(tokens.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const [call] = calls;
    expect(call?.url).toBe('https://auth.tidal.com/v1/oauth2/token');
    expect(call?.init.method).toBe('POST');
    const body = call?.init.body as URLSearchParams;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('code-1');
    expect(body.get('code_verifier')).toBe('verifier-1');
    expect(body.get('redirect_uri')).toBe('http://localhost:3000/callback');
    expect(call?.init.headers).toMatchObject({
      Authorization: `Basic ${Buffer.from('cid:secret').toString('base64')}`,
    });
  });

  it('rejects when the token endpoint fails', async () => {
    const fetchImpl = (async () =>
      new Response('invalid_grant', { status: 400 })) as unknown as typeof fetch;

    await expect(
      exchangeAuthorizationCode({
        clientId: 'cid',
        clientSecret: 'secret',
        code: 'bad',
        codeVerifier: 'v',
        redirectUri: 'http://localhost/cb',
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(TidalApiError);
  });

  it('rejects when access_token is missing', async () => {
    const fetchImpl = (async () => jsonResponse({ refresh_token: 'r' })) as unknown as typeof fetch;

    await expect(
      exchangeAuthorizationCode({
        clientId: 'cid',
        clientSecret: 'secret',
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'http://localhost/cb',
        fetchImpl,
      }),
    ).rejects.toThrow(/missing access_token/);
  });
});

describe('refreshAccessToken', () => {
  it('posts the refresh_token grant', async () => {
    let captured: URLSearchParams | null = null;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      captured = init.body as URLSearchParams;
      return jsonResponse({ access_token: 'new', refresh_token: 'r2', expires_in: 60 });
    }) as unknown as typeof fetch;

    const tokens = await refreshAccessToken({
      clientId: 'cid',
      clientSecret: 'secret',
      refreshToken: 'r1',
      fetchImpl,
    });

    expect(tokens.accessToken).toBe('new');
    expect(tokens.refreshToken).toBe('r2');
    expect(captured?.get('grant_type')).toBe('refresh_token');
    expect(captured?.get('refresh_token')).toBe('r1');
  });

  it('keeps the current refresh token when the response omits it', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ access_token: 'new', expires_in: 60 })) as unknown as typeof fetch;

    const tokens = await refreshAccessToken({
      clientId: 'cid',
      clientSecret: 'secret',
      refreshToken: 'r1',
      fetchImpl,
    });

    expect(tokens.accessToken).toBe('new');
    expect(tokens.refreshToken).toBe('r1');
  });
});
