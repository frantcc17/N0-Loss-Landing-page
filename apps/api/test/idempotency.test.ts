// Phase 7 (SPEC.md, "Seguridad"): money endpoints are idempotent with a key per request.
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDb } from '../src/demo/db.js';
import type { Db } from '../src/demo/db.js';
import { loadParams } from '../src/demo/params.js';
import { createDemoRouter } from '../src/demo/router.js';
import { assignGroup } from '../src/demo/service.js';
import { localMidnight } from '../src/demo/time.js';

let db: Db;
let base = '';
let server: ReturnType<express.Express['listen']>;
let user = 0;
const now = new Date(localMidnight('2026-11-16', 'Europe/Madrid').getTime() + 10 * 3_600_000);

async function call(method: string, path: string, key: string | null, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-test-user': String(user), ...(key ? { 'Idempotency-Key': key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}
const count = async (kind: string): Promise<number> => Number((await db.query<{ n: number }>('select count(*)::int as n from movements where kind = $1', [kind]))[0]?.n);

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
  const w = await db.query<{ id: number }>("insert into waitlist (email, country, deposit_size, confirmed_at) values ('i@example.com', 'ES', 'ND', now()) returning id");
  user = Number((await db.query<{ id: number }>("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, 'i@example.com', 'x', now()) returning id", [w[0]?.id]))[0]?.id);
  let seed = 1;
  while (assignGroup(String(seed), user, loadParams()) !== 'league') seed += 1;
  const app = express();
  app.use(createDemoRouter({
    db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed),
    authenticate: async req => (req.header('x-test-user') ? { userId: Number(req.header('x-test-user')), email: 'i@example.com' } : null),
  }));
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express recognises an error handler by its four parameters
  app.use((err: { status?: number; code?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ ok: false, code: err.code, message: err.message });
  });
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await call('POST', '/demo/start', null, { objectiveCents: 3000, consentMetrics: false });
}, 60_000);

afterAll(() => {
  server.close();
});

describe('idempotent money endpoints', () => {
  it('a repeated payroll with the same key returns the same answer and pays once', async () => {
    const first = await call('POST', '/demo/payroll', 'payroll-key-0001');
    const again = await call('POST', '/demo/payroll', 'payroll-key-0001');
    expect(first.status).toBe(200);
    expect(again).toEqual(first);
    expect(await count('payroll')).toBe(1);
  });

  it('rejects a key reused for another operation and a malformed key', async () => {
    expect(await call('POST', '/demo/deposit', 'payroll-key-0001', { amountCents: 1000 })).toMatchObject({ status: 422, json: { code: 'idempotency_key_reused' } });
    expect(await call('POST', '/demo/deposit', 'bad key!', { amountCents: 1000 })).toMatchObject({ status: 422, json: { code: 'idempotency_key' } });
    expect(await count('deposit')).toBe(0);
  });

  it('frees the key of a failed request, so it can be retried', async () => {
    expect((await call('POST', '/demo/deposit', 'deposit-key-0001', { amountCents: 999_999 })).status).toBe(422);
    expect((await call('POST', '/demo/deposit', 'deposit-key-0001', { amountCents: 1000 })).status).toBe(200);
    expect((await call('POST', '/demo/deposit', 'deposit-key-0001', { amountCents: 1000 })).status).toBe(200);
    expect(await count('deposit')).toBe(1);
  });

  it('answers 409 while the first request with that key is still running', async () => {
    await db.query("insert into idempotency_keys (user_id, key, route) values ($1, 'running-key-001', 'POST /demo/withdraw')", [user]);
    expect(await call('POST', '/demo/withdraw', 'running-key-001', { amountCents: 100 })).toMatchObject({ status: 409, json: { code: 'in_progress' } });
  });

  it('without a key, requests work as before', async () => {
    expect((await call('POST', '/demo/deposit', null, { amountCents: 500 })).status).toBe(200);
    expect(await count('deposit')).toBe(2);
  });
});
