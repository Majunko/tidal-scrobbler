import { describe, expect, it } from 'vitest';
import { createStorage, normalizeStorageBackend } from '../src/index.js';
import { resolvePostgresSsl } from '../src/storage/postgres.js';

describe('normalizeStorageBackend', () => {
  it('defaults to sqlite', () => {
    expect(normalizeStorageBackend()).toBe('sqlite');
    expect(normalizeStorageBackend('')).toBe('sqlite');
  });

  it('accepts sqlite, postgres and the supabase alias', () => {
    expect(normalizeStorageBackend('sqlite')).toBe('sqlite');
    expect(normalizeStorageBackend('postgres')).toBe('postgres');
    expect(normalizeStorageBackend('postgresql')).toBe('postgres');
    expect(normalizeStorageBackend(' SUPABASE ')).toBe('postgres');
  });

  it('rejects unknown backends', () => {
    expect(() => normalizeStorageBackend('mysql')).toThrow(/Unknown DB_BACKEND/);
  });
});

describe('createStorage', () => {
  it('builds SQLite by default', () => {
    const storage = createStorage({ sqlitePath: ':memory:' });
    expect(storage).toBeDefined();
  });

  it('requires a connection string for postgres', () => {
    expect(() => createStorage({ backend: 'postgres' })).toThrow(/DATABASE_URL/);
  });

  it('builds a Postgres adapter when a URL is provided', () => {
    const storage = createStorage({
      backend: 'supabase',
      databaseUrl: 'postgresql://user:pass@localhost:5432/db',
    });
    expect(storage).toBeDefined();
  });
});

describe('resolvePostgresSsl', () => {
  it('requires TLS with certificate validation when nothing is configured', () => {
    expect(resolvePostgresSsl('postgresql://user:pass@host:5432/db', undefined)).toEqual({
      rejectUnauthorized: true,
    });
  });

  it('respects an explicit ssl mode in the URL or the caller', () => {
    expect(
      resolvePostgresSsl('postgresql://user:pass@host:5432/db?sslmode=disable', undefined),
    ).toBeUndefined();
    expect(
      resolvePostgresSsl('postgresql://user:pass@host:5432/db?sslmode=require', undefined),
    ).toBeUndefined();
    expect(resolvePostgresSsl('postgresql://user:pass@host:5432/db', false)).toBe(false);
    expect(
      resolvePostgresSsl('postgresql://user:pass@host:5432/db', { rejectUnauthorized: false }),
    ).toEqual({ rejectUnauthorized: false });
  });
});
