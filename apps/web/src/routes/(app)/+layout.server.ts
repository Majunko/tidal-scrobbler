import { loadWebConfig } from '../../lib/server/config';

export const load = async () => {
  const config = loadWebConfig();
  return {
    mode: config.demoMode ? ('demo' as const) : ('live' as const),
    authEnabled: Boolean(config.authPassword),
  };
};
