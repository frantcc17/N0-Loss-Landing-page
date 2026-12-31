// GET /demo/transactions: every testnet transaction of the reto, public and without saying whose it is.
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDb } from '../src/demo/db.js';
import type { Db } from '../src/demo/db.js';
import { createDemoRouter } from '../src/demo/router.js';
import { startDemo } from '../src/demo/service.js';
import { TRANSACTIONS_PAGE } from '../src/demo/transactions.js';
import type { TransactionsView } from '../src/demo/transactions.js';

let db: Db;
let server: ReturnType<express.Express['listen']>;
let base = '';
let participant = '';
const now = new Date('2027-02-15T10:00:00Z');
const hash = (n: number): string => n.toString(16).padStart(64, '0');
const get = async (query = ''): Promise<{ status: number; cache: string | null; text: string; view: TransactionsView }> => {
  const res = await fetch(`${base}/demo/transactions${query}`);
  const text = await res.text();
  return { status: res.status, cache: res.headers.get('cache-control'), text, view: JSON.parse(text) as TransactionsView };
};
const job = (kind: string, payload: object, status: string, tx: string | null): Promise<unknown> =>
  db.query("insert into chain_jobs (lane, kind, payload, status, tx_hash, done_at) values ('x', $1, $2, $3, $4, $5)", [kind, JSON.stringify(payload), status, tx, now]);

async function account(email: string): Promise<number> {
  const w = await db.query<{ id: number }>("insert into waitlist (email, country, deposit_size, confirmed_at) values ($1, 'ES', 'ND', now()) returning id", [email]);
  const a = await db.query<{ id: number }>("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', now()) returning id", [w[0]?.id, email]);
  return Number(a[0]?.id);
}

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
  const person = await account('person@example.com');
  const boss = await account('boss@n0loss.com');
  const deps = { db, now: () => now, eventSalt: 's', adminEmails: [], teamEmails: ['boss@n0loss.com'], newSeed: () => '1' };
  await startDemo(deps, person, { objectiveCents: 3000, consentMetrics: false }, 'person@example.com');
  await startDemo(deps, boss, { objectiveCents: 3000, consentMetrics: false }, 'boss@n0loss.com');
  const idOf = async (user: number): Promise<string> => String((await db.query('select id from participants where user_id = $1', [user]))[0]?.id);
  participant = await idOf(person);
  const team = await idOf(boss);
  const cohort = String((await db.query('select id from cohorts'))[0]?.id);
  await job('account_create', { participantId: participant }, 'done', hash(1));
  await job('mint', { participantId: participant, cents: 10000 }, 'done', hash(2));
  await job('vault_deposit', { participantId: participant, cents: 4000 }, 'done', hash(3));
  await job('vault_deposit', { participantId: team, cents: 4000 }, 'done', hash(4));
  await job('close_publish', { cohortId: cohort, day: 3 }, 'done', hash(5));
  await job('ttl_extend', { contracts: ['C1'] }, 'done', hash(6));
  // Not on the chain: without hash, still pending or failed.
  await job('close_done', { cohortId: cohort, day: 3 }, 'done', '');
  await job('mint', { participantId: participant }, 'pending', hash(7));
  await job('mint', { participantId: participant }, 'failed', null);
  const app = express();
  app.use(createDemoRouter({ ...deps, authenticate: () => Promise.resolve(null) }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 120_000);

afterAll(() => { server.close(); });

describe('public transactions', () => {
  it('lists what is on the chain, newest first, with no session', async () => {
    const { status, cache, view } = await get();
    expect(status).toBe(200);
    expect(cache).toContain('public');
    expect(view.items.map(i => [i.kind, i.origin, i.league])).toEqual([
      ['ttl_extend', 'auto', null], ['close_publish', 'auto', 1], ['vault_deposit', 'team', 1], ['vault_deposit', 'people', 1], ['mint', 'people', 1], ['account_create', 'auto', 1],
    ]);
    expect(view.items[0]).toMatchObject({ tx: hash(6), at: now.toISOString() });
    expect(view.next).toBeNull();
  });

  it('counts participants apart from the team and the automatic ones', async () => {
    expect((await get()).view.totals).toEqual({ people: 2, team: 1, auto: 3, savings: 1 });
    const people = (await get('?origin=people')).view;
    expect(people.items.map(i => i.kind)).toEqual(['vault_deposit', 'mint']);
    expect(people.totals.auto).toBe(3);
  });

  it('never says whose it is', async () => {
    const { text, view } = await get();
    for (const secret of [participant, 'example.com', 'Ahorrador', 'cents', '4000']) expect(text).not.toContain(secret);
    expect(Object.keys(view.items[0] ?? {}).sort()).toEqual(['at', 'id', 'kind', 'league', 'origin', 'tx']);
  });

  it('ignores filters it does not know', async () => {
    expect((await get("?origin=x'&before=1;drop")).view.items).toHaveLength(6);
    expect((await get('?origin=people&origin=auto')).status).toBe(200);
  });

  it('pages through the whole list without repeating or skipping', async () => {
    for (let n = 0; n < TRANSACTIONS_PAGE + 10; n += 1) await job('ttl_extend', { contracts: [] }, 'done', hash(100 + n));
    const first = (await get()).view;
    expect(first.items).toHaveLength(TRANSACTIONS_PAGE);
    const second = (await get(`?before=${first.next ?? ''}`)).view;
    expect(second.next).toBeNull();
    expect(new Set([...first.items, ...second.items].map(i => i.id)).size).toBe(TRANSACTIONS_PAGE + 16);
  });
});
