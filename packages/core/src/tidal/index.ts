export { TidalApiError } from './errors.js';
export { TokenBucket, type TokenBucketOptions } from './limiter.js';
export { createTidalClient, type TidalClientOptions } from './client.js';
export { createFakeTidalClient, type FakeTrack, type FakeTidalOptions } from './fake.js';
export { createDemoTidalClient, type DemoClientOptions } from '../fixtures/demo-client.js';
export {
  DEFAULT_AUTHORIZE_URL,
  DEFAULT_SCOPES,
  DEFAULT_TOKEN_URL,
  buildAuthorizeUrl,
  createPkcePair,
  createState,
  exchangeAuthorizationCode,
  refreshAccessToken,
  type AuthorizeUrlInput,
  type ExchangeCodeInput,
  type PkcePair,
  type RefreshTokenInput,
} from './oauth.js';
export type {
  AddResult,
  PlaylistItem,
  PlaylistSummary,
  RateLimiter,
  RemoveResult,
  TidalPort,
  TidalTokens,
  TokenStore,
  TrackDetails,
} from './types.js';
