// Phase 7: team accounts never collect prizes, and the panel shows the testnet queue.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDb } from '../src/demo/db.js';
import type { Db } from '../src/demo/db.js';
import { getAdminMetrics, isTeamEmail, startDemo } from '../src/demo/service.js';
import type { DemoDeps } from '../src/demo/service.js';
import { localMidnight } from '../src/demo/time.js';

let db: Db;
let deps: DemoDeps;

async function account(email: string): Promise<number> {
  const w = await db.query<{ id: number }>("insert into waitlist (email, country, deposit_size, confirmed_at) values ($1, 'ES', 'ND', now()) returning id", [email]);
  return Number((await db.query<{ id: number }>("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', now()) returning id", [w[0]?.id, email]))[0]?.id);
}

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
  const now = new Date(localMidnight('2026-11-16', 'Europe/Madrid').getTime() + 10 * 3_600_000);
  deps = { db, now: () => now, eventSalt: 's', adminEmails: ['Boss@N0loss.com'], teamEmails: ['dev@n0loss.com'], newSeed: () => '1' };
}, 60_000);

describe('team accounts', () => {
  it('recognises admins and the team, ignoring case and spaces', () => {
    expect(isTeamEmail(deps, ' boss@n0loss.com')).toBe(true);
    expect(isTeamEmail(deps, 'DEV@n0loss.com')).toBe(true);
    expect(isTeamEmail(deps, 'someone@example.com')).toBe(false);
    expect(isTeamEmail(deps, undefined)).toBe(false);
  });

  it('starts team members excluded from prizes, and everyone else not', async () => {
    const dev = await account('dev@n0loss.com');
    const user = await account('user@example.com');
    await startDemo(deps, dev, { objectiveCents: 3000, consentMetrics: false }, 'dev@n0loss.com');
    await startDemo(deps, user, { objectiveCents: 3000, consentMetrics: false }, 'user@example.com');
    const rows = await db.query<{ user_id: number; excluded_from_prizes: boolean }>('select user_id, excluded_from_prizes from participants order by user_id');
    expect(rows.map(r => [Number(r.user_id), r.excluded_from_prizes])).toEqual([[dev, true], [user, false]]);
  });
});

describe('the panel shows the testnet queue', () => {
  it('counts pending and failed jobs', async () => {
    await db.query("insert into chain_jobs (lane, kind, status) values ('p:x', 'mint', 'pending'), ('p:x', 'mint', 'running'), ('p:y', 'mint', 'failed'), ('p:z', 'mint', 'done')");
    const report = await getAdminMetrics(deps, 'boss@n0loss.com');
    expect(report.chainJobs).toMatchObject({ pending: 2, failed: 1 });
    expect((report.chainJobs as { oldestPendingAt: string | null }).oldestPendingAt).not.toBeNull();
  });
});
