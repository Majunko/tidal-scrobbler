import http from 'node:http';
import {
  buildAuthorizeUrl,
  createPkcePair,
  createState,
  exchangeAuthorizationCode,
} from '@tidal/core';
import { loadTidalCredentials } from '../config.js';
import { createEnvTokenStore } from '../token-store.js';

const main = async (): Promise<void> => {
  const credentials = loadTidalCredentials();
  const { verifier, challenge } = createPkcePair();
  const state = createState();
  const redirect = new URL(credentials.redirectUri);
  const port = Number(redirect.port || 3000);

  const authUrl = buildAuthorizeUrl({
    clientId: credentials.clientId,
    redirectUri: credentials.redirectUri,
    state,
    codeChallenge: challenge,
  });

  console.log('Open this URL in your browser and authorize the app:\n');
  console.log(authUrl);
  console.log(`\nWaiting for the callback on ${credentials.redirectUri}`);

  await new Promise<void>((resolve, reject) => {
    const server = http.createServer((request, response) => {
      if (!request.url?.startsWith(redirect.pathname)) return;

      void (async () => {
        try {
          const params = new URL(request.url ?? '', `http://localhost:${port}`).searchParams;
          const code = params.get('code');
          const returnedState = params.get('state');

          if (returnedState !== state) {
            response.statusCode = 400;
            response.end('Invalid state. Close this window and try again.');
            throw new Error('OAuth state mismatch: the callback does not belong to this flow.');
          }
          if (!code) {
            response.statusCode = 400;
            response.end('Missing authorization code.');
            throw new Error('Missing authorization code in callback.');
          }

          const tokens = await exchangeAuthorizationCode({
            clientId: credentials.clientId,
            clientSecret: credentials.clientSecret,
            code,
            codeVerifier: verifier,
            redirectUri: credentials.redirectUri,
          });

          createEnvTokenStore(process.env, credentials.envFile).save(tokens);
          response.end('Authorization received. You can close this window.');
          console.log('Tokens saved to .env');
          server.close();
          resolve();
        } catch (error) {
          server.close();
          reject(error);
        }
      })();
    });

    server.on('error', reject);
    server.listen(port, () => {
      console.log(`Listening on http://localhost:${port}${redirect.pathname}`);
    });
  });
};

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
