// Phase 7 (SPEC.md, "Seguridad"): explicit CORS origins, rate limits in a shared store and
// sessions that expire after 30 days of inactivity. These are the landing's CommonJS modules.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';
import { beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { isAllowedOrigin, parseAllowedOrigins, requestHostOf } = require('../cors.js') as {
  isAllowedOrigin: (origin: string | undefined, ctx: { allowed: string[]; requestHost?: string; publicOrigin?: string | null; production: boolean }) => boolean;
  parseAllowedOrigins: (value: string | undefined, warn?: (m: string) => void) => string[];
  requestHostOf: (req: { headers: Record<string, string | string[] | undefined> }) => string | undefined;
};
const { PostgresRateLimitStore } = require('../rate-limit-store.js') as {
  PostgresRateLimitStore: new (o: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; prefix: string; now?: () => Date }) => {
    init(o: { windowMs: number }): void;
    increment(key: string): Promise<{ totalHits: number; resetTime: Date }>;
    decrement(key: string): Promise<void>;
    resetKey(key: string): Promise<void>;
  };
};
const { slideSession } = require('../sessions.js') as { slideSession: (q: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>, hash: string, now?: Date) => Promise<boolean> };
const rateLimit = require('express-rate-limit') as (o: Record<string, unknown>) => express.RequestHandler;

let pg: PGlite;
const query = (sql: string, params?: unknown[]) => pg.query(sql, params) as Promise<{ rows: unknown[] }>;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
}, 60_000);

describe('CORS: explicit origins only', () => {
  const ctx = { allowed: ['https://partner.example'], requestHost: 'n0-loss-preview-abc.vercel.app', publicOrigin: 'https://n0loss.com', production: true };

  it('ignores wildcard patterns and warns', () => {
    const warnings: string[] = [];
    expect(parseAllowedOrigins('https://a.com/, https://*.vercel.app ,', m => warnings.push(m))).toEqual(['https://a.com']);
    expect(warnings[0]).toContain('*.vercel.app');
  });

  it('allows no origin, the site itself (also a preview deployment), PUBLIC_URL with or without www and listed origins', () => {
    expect(isAllowedOrigin(undefined, ctx)).toBe(true);
    expect(isAllowedOrigin('https://n0-loss-preview-abc.vercel.app', ctx)).toBe(true);
    expect(isAllowedOrigin('https://n0loss.com', ctx)).toBe(true);
    expect(isAllowedOrigin('https://www.n0loss.com/', ctx)).toBe(true);
    expect(isAllowedOrigin('https://partner.example', ctx)).toBe(true);
  });

  it('rejects any other origin, other previews and localhost in production', () => {
    expect(isAllowedOrigin('https://evil.vercel.app', ctx)).toBe(false);
    expect(isAllowedOrigin('http://n0loss.com', ctx)).toBe(false);
    expect(isAllowedOrigin('https://n0loss.com.evil.com', ctx)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', ctx)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', { ...ctx, production: false })).toBe(true);
    expect(isAllowedOrigin('not a url', ctx)).toBe(false);
    // An empty list no longer lets everyone in.
    expect(isAllowedOrigin('https://random.example', { allowed: [], production: true })).toBe(false);
  });

  it('reads the host behind the proxy', () => {
    expect(requestHostOf({ headers: { 'x-forwarded-host': 'a.vercel.app, b', host: 'internal' } })).toBe('a.vercel.app');
    expect(requestHostOf({ headers: { host: 'n0loss.com' } })).toBe('n0loss.com');
  });
});

describe('rate limits in Postgres', () => {
  it('counts hits per key across store instances and restarts the window', async () => {
    let now = new Date('2026-11-15T10:00:00Z');
    const a = new PostgresRateLimitStore({ query, prefix: 't:', now: () => now });
    const b = new PostgresRateLimitStore({ query, prefix: 't:', now: () => now });
    a.init({ windowMs: 60_000 });
    b.init({ windowMs: 60_000 });
    expect((await a.increment('1.2.3.4')).totalHits).toBe(1);
    expect((await b.increment('1.2.3.4')).totalHits).toBe(2); // another serverless instance sees the same counter
    await b.decrement('1.2.3.4');
    expect((await a.increment('1.2.3.4')).totalHits).toBe(2);
    now = new Date(now.getTime() + 61_000);
    const fresh = await a.increment('1.2.3.4');
    expect(fresh.totalHits).toBe(1);
    expect(fresh.resetTime.getTime()).toBe(now.getTime() + 60_000);
    await a.resetKey('1.2.3.4');
    expect((await b.increment('1.2.3.4')).totalHits).toBe(1);
  });

  it('blocks with 429 through express-rate-limit once the limit is reached', async () => {
    const app = express();
    app.set('trust proxy', 1);
    app.use(rateLimit({ windowMs: 60_000, limit: 2, standardHeaders: true, legacyHeaders: false, passOnStoreError: true, store: new PostgresRateLimitStore({ query, prefix: 'http:' }) }));
    app.get('/', (_req, res) => { res.json({ ok: true }); });
    const server = app.listen(0);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await fetch(url, { headers: { 'x-forwarded-for': '9.9.9.9' } })).status);
    server.close();
    expect(codes).toEqual([200, 200, 429]);
  });
});

describe('sessions expire after 30 days of inactivity', () => {
  it('renews a live session at most once a day and never an expired one', async () => {
    await pg.query("insert into waitlist (email, country, deposit_size, confirmed_at) values ('s@example.com', 'ES', 'ND', now())");
    await pg.query("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ((select id from waitlist where email = 's@example.com'), 's@example.com', 'x', now())");
    const login = new Date('2026-11-01T10:00:00Z');
    await pg.query("insert into account_sessions (account_id, token_hash, expires_at) values ((select id from account_users where email = 's@example.com'), $1, $2)", ['h'.repeat(64), new Date(login.getTime() + 30 * 86_400_000)]);
    const expiry = async (): Promise<number> => new Date(String((await pg.query<{ expires_at: string }>('select expires_at from account_sessions')).rows[0]?.expires_at)).getTime();
    expect(await slideSession(query, 'h'.repeat(64), new Date(login.getTime() + 3_600_000))).toBe(false); // renewed less than a day ago
    const later = new Date(login.getTime() + 20 * 86_400_000);
    expect(await slideSession(query, 'h'.repeat(64), later)).toBe(true);
    expect(await expiry()).toBe(later.getTime() + 30 * 86_400_000);
    expect(await slideSession(query, 'h'.repeat(64), new Date(later.getTime() + 31 * 86_400_000))).toBe(false); // already expired
  });
});
