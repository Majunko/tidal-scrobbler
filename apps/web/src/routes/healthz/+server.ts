import type { RequestHandler } from './$types';
import { loadWebConfig } from '../../lib/server/config';
import { getLiveStorage } from '../../lib/server/database';

/** Liveness + database check for Docker/monitoring. Never includes secrets. */
export const GET: RequestHandler = async () => {
  const config = loadWebConfig();

  if (!config.demoMode) {
    try {
      const storage = await getLiveStorage();
      await storage.getConfig('__healthz__');
    } catch (error) {
      console.error('Health check failed:', (error as Error).message);
      return new Response('database unavailable\n', {
        status: 503,
        headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
      });
    }
  }

  return new Response('ok', {
    status: 200,
    headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
  });
};
