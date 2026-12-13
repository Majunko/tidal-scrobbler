import { randomBytes } from 'node:crypto';
import { timingSafeEqualString } from '@tidal/core';
import type { WebConfig } from './config';

let generatedToken: string | null = null;

/**
 * Token that proves access to the server console before the instance password
 * is created. It is printed once (unless SETUP_TOKEN is provided) and kept in
 * memory, so restarting the process rotates it.
 */
export const setupToken = (config: WebConfig): string => {
  if (config.setupToken) return config.setupToken;
  if (!generatedToken) {
    generatedToken = randomBytes(24).toString('base64url');
    console.log('\n=== tidal-scrobbler first run ===');
    console.log('No password is configured yet.');
    console.log(`Open ${config.origin}/first-run and paste this setup token:\n`);
    console.log(`  ${generatedToken}\n`);
    console.log('================================\n');
  }
  return generatedToken;
};

export const verifySetupToken = (config: WebConfig, input: string): boolean =>
  timingSafeEqualString(input, setupToken(config));
