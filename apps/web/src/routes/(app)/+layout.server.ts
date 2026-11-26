import { loadWebConfig } from '../../lib/server/config';
import { getDemoContext, getLiveStorage } from '../../lib/server/database';

export const load = async () => {
  const config = loadWebConfig();
  const storage = config.demoMode ? (await getDemoContext()).storage : await getLiveStorage();

  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    authEnabled: Boolean(config.authPassword),
    reviewCount: await storage.countImportItems('review'),
  };
};
