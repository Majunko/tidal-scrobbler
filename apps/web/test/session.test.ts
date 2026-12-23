import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Cookies } from '@sveltejs/kit';
import { startSession } from '../src/lib/server/session';

const captureCookies = () => {
  const calls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
  const cookies = {
    set: (name: string, value: string, options: Record<string, unknown>) => {
      calls.push({ name, value, options });
    },
  } as unknown as Cookies;
  return { calls, cookies };
};

const dataDir = () => mkdtempSync(join(tmpdir(), 'tidal-session-'));

describe('startSession', () => {
  it('sets an HttpOnly, SameSite=Lax, Secure cookie for an https request', () => {
    const { calls, cookies } = captureCookies();
    startSession(
      cookies,
      new URL('https://tidal.example/login'),
      dataDir(),
      'https://tidal.example',
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]?.options).toMatchObject({
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
    });
  });

  it('keeps Secure when the configured origin is https behind a proxy', () => {
    const { calls, cookies } = captureCookies();
    startSession(
      cookies,
      new URL('http://127.0.0.1:3000/login'),
      dataDir(),
      'https://tidal.example',
    );

    expect(calls[0]?.options.secure).toBe(true);
  });

  it('allows plain http for local development', () => {
    const { calls, cookies } = captureCookies();
    startSession(
      cookies,
      new URL('http://localhost:3000/login'),
      dataDir(),
      'http://localhost:3000',
    );

    expect(calls[0]?.options.secure).toBe(false);
    expect(calls[0]?.options.httpOnly).toBe(true);
  });
});
