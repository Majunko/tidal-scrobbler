import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadWebConfig } from '../src/lib/server/config';

let dirs: string[] = [];

const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'tidal-config-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

describe('loadWebConfig', () => {
  it('defaults to SQLite on the data dir', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({ DATA_DIR: dataDir });
    expect(config.dbBackend).toBe('sqlite');
    expect(config.databasePath).toBe(join(dataDir, 'scrobbles.db'));
    expect(config.backendSource).toBe('default');
    expect(config.databaseUrl).toBeNull();
  });

  it('reads Postgres from the environment', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({
      DATA_DIR: dataDir,
      DB_BACKEND: 'postgres',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      DATABASE_SSL: 'verify-full',
    });
    expect(config.dbBackend).toBe('postgres');
    expect(config.backendSource).toBe('env');
    expect(config.databaseUrl).toBe('postgresql://user:pass@localhost:5432/db');
    expect(config.databaseSsl).toBe(true);
    expect(config.databaseSslSetting).toBe('verify-full');
  });

  it('accepts the supabase alias and SUPABASE_DB_URL', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({
      DATA_DIR: dataDir,
      DB_BACKEND: 'supabase',
      SUPABASE_DB_URL: 'postgresql://user:pass@localhost:6543/db',
    });
    expect(config.dbBackend).toBe('postgres');
    expect(config.databaseUrl).toBe('postgresql://user:pass@localhost:6543/db');
  });

  it('reads the backend persisted by the setup wizard', () => {
    const dataDir = tempDir();
    writeFileSync(
      join(dataDir, 'bootstrap.json'),
      JSON.stringify({
        backend: 'postgres',
        databaseUrl: 'postgresql://user:pass@localhost:5432/db',
        ssl: 'require',
      }),
    );
    const config = loadWebConfig({ DATA_DIR: dataDir });
    expect(config.dbBackend).toBe('postgres');
    expect(config.backendSource).toBe('bootstrap');
    expect(config.databaseUrl).toBe('postgresql://user:pass@localhost:5432/db');
    expect(config.databaseSsl).toEqual({ rejectUnauthorized: false });
  });

  it('lets the environment override the bootstrap file', () => {
    const dataDir = tempDir();
    writeFileSync(
      join(dataDir, 'bootstrap.json'),
      JSON.stringify({ backend: 'postgres', databaseUrl: 'postgresql://bootstrap' }),
    );
    const config = loadWebConfig({
      DATA_DIR: dataDir,
      DB_BACKEND: 'sqlite',
      DATABASE_URL: 'postgresql://env',
    });
    expect(config.dbBackend).toBe('sqlite');
    expect(config.backendSource).toBe('env');
    expect(config.databaseUrl).toBe('postgresql://env');
  });

  it('derives the Tidal callback from ORIGIN', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({ DATA_DIR: dataDir, ORIGIN: 'https://tidal.example.com/' });
    expect(config.tidalRedirectUri).toBe('https://tidal.example.com/callback');
  });

  it('uses TIDAL_REDIRECT_URI when provided', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({
      DATA_DIR: dataDir,
      ORIGIN: 'https://tidal.example.com',
      TIDAL_REDIRECT_URI: 'http://localhost:3000/callback',
    });
    expect(config.tidalRedirectUri).toBe('http://localhost:3000/callback');
  });

  it('defaults the Tidal callback to localhost', () => {
    const dataDir = tempDir();
    const config = loadWebConfig({ DATA_DIR: dataDir });
    expect(config.origin).toBe('http://localhost:3000');
    expect(config.tidalRedirectUri).toBe('http://localhost:3000/callback');
  });
});
