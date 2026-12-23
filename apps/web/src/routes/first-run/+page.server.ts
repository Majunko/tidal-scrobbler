import { existsSync } from 'node:fs';
import { fail, isRedirect, redirect } from '@sveltejs/kit';
import { createStorage, type Storage, type StorageBackend } from '@tidal/core';
import {
  hasStoredPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  setPassword,
} from '../../lib/server/account';
import {
  loadWebConfig,
  resolveDatabaseSsl,
  saveStorageBootstrap,
  type DatabaseSsl,
} from '../../lib/server/config';
import { getLiveStorage, resetLiveStorage } from '../../lib/server/database';
import { setCachedHasPassword } from '../../lib/server/password-cache';
import { startSession } from '../../lib/server/session';
import { verifySetupToken } from '../../lib/server/setup-token';
import type { Actions, PageServerLoad } from './$types';

const asBackend = (value: string): StorageBackend | null => {
  if (value === 'sqlite') return 'sqlite';
  if (value === 'postgres' || value === 'supabase') return 'postgres';
  return null;
};

const asSsl = (value: string): DatabaseSsl | null => {
  if (value === '' || value === 'require' || value === 'verify-full' || value === 'disable') {
    return value === '' ? null : value;
  }
  return null;
};

export const load: PageServerLoad = async ({ locals }) => {
  const config = loadWebConfig();
  if (config.demoMode || config.authPassword || locals.authenticated) {
    throw redirect(303, '/');
  }

  // On a brand-new SQLite install the file does not exist yet. Do not create it
  // just to answer "is there a password?": let the admin choose a backend first.
  const freshSqlite =
    config.dbBackend === 'sqlite' &&
    config.backendSource === 'default' &&
    !existsSync(config.databasePath);
  const missingPostgresUrl = config.dbBackend === 'postgres' && !config.databaseUrl;

  if (!freshSqlite && !missingPostgresUrl) {
    try {
      if (await hasStoredPassword(await getLiveStorage())) throw redirect(303, '/login');
    } catch (error) {
      if (isRedirect(error)) throw error;
      // Keep showing the form: the admin may need to correct the connection.
      console.warn('Could not check the stored password:', (error as Error).message);
    }
  }

  return {
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
    backend: config.dbBackend,
    backendLocked: config.backendSource === 'env',
    databaseUrlConfigured: Boolean(config.databaseUrl),
    databaseSsl: config.databaseSslSetting ?? 'require',
  };
};

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
    const config = loadWebConfig();
    if (config.demoMode || config.authPassword) throw redirect(303, '/');

    const form = await request.formData();
    const token = String(form.get('token') ?? '').trim();
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirm') ?? '');

    if (!token) {
      return fail(400, { error: 'Paste the setup token from the server log.' });
    }

    if (!verifySetupToken(config, token)) {
      return fail(400, { error: 'That setup token is not valid.' });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return fail(400, { error: `Use at most ${MAX_PASSWORD_LENGTH} characters.` });
    }

    if (password !== confirm) {
      return fail(400, { error: 'The two passwords do not match.' });
    }

    const requestedBackend =
      config.backendSource === 'env'
        ? config.dbBackend
        : asBackend(String(form.get('backend') ?? 'sqlite'));
    if (!requestedBackend) {
      return fail(400, { error: 'Choose SQLite or PostgreSQL.' });
    }

    const submittedUrl = String(form.get('databaseUrl') ?? '').trim();
    const databaseUrl = requestedBackend === 'postgres' ? submittedUrl || config.databaseUrl : null;
    if (requestedBackend === 'postgres' && !databaseUrl) {
      return fail(400, { error: 'A PostgreSQL connection string is required.' });
    }

    const submittedSsl = asSsl(String(form.get('ssl') ?? '').trim());
    if (submittedSsl === null && String(form.get('ssl') ?? '').trim() !== '') {
      return fail(400, { error: 'Unknown SSL mode.' });
    }
    const sslValue: DatabaseSsl | null =
      submittedSsl ??
      config.databaseSslSetting ??
      (requestedBackend === 'postgres' ? 'require' : null);

    // Connect once before persisting anything, so a typo does not leave the
    // instance pointed at an unreachable database.
    const probe = createStorage({
      backend: requestedBackend,
      sqlitePath: config.databasePath,
      databaseUrl,
      ssl: resolveDatabaseSsl(sslValue ?? undefined),
    });
    let passwordAlreadySet = false;
    try {
      await probe.connect();
      await probe.ensureSchema();
      passwordAlreadySet = await hasStoredPassword(probe);
    } catch (error) {
      await probe.close().catch(() => {});
      console.error('Setup database probe failed:', (error as Error).message);
      return fail(400, {
        error: 'Could not connect to the database. Check the connection string and the server log.',
      });
    }
    await probe.close().catch(() => {});

    if (
      config.backendSource !== 'env' ||
      (requestedBackend === 'postgres' && !config.databaseUrl)
    ) {
      const persistedUrl =
        submittedUrl || (config.backendSource === 'bootstrap' ? config.databaseUrl : null) || null;
      try {
        saveStorageBootstrap(config.bootstrapPath, {
          backend: requestedBackend,
          databaseUrl: persistedUrl ?? undefined,
          ssl: sslValue ?? undefined,
        });
      } catch (error) {
        console.error('Saving the database choice failed:', (error as Error).message);
        return fail(500, {
          error: 'Could not save the database choice. Check the server log and file permissions.',
        });
      }
    }

    await resetLiveStorage();

    if (passwordAlreadySet) {
      setCachedHasPassword(true);
      throw redirect(303, '/login');
    }

    let storage: Storage;
    try {
      storage = await getLiveStorage();
    } catch (error) {
      console.error('Opening the configured database failed:', (error as Error).message);
      return fail(500, {
        error: 'The database was saved but could not be opened. Check the server log.',
      });
    }
    // Two admins could submit at once; whoever is second must not overwrite the
    // password the first one created.
    if (await hasStoredPassword(storage)) {
      setCachedHasPassword(true);
      throw redirect(303, '/login');
    }

    await setPassword(storage, password);
    setCachedHasPassword(true);
    startSession(cookies, url, config.dataDir, config.origin);

    throw redirect(303, '/');
  },
};
