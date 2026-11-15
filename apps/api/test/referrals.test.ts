// "Invitar" shows how many invitations are registered and how many are valid, never who
// (SPEC deviation accepted by the founder: listing each invitee would expose third parties).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { REFERRAL_STATS_SQL } = require('../referrals.js') as { REFERRAL_STATS_SQL: string };

let pg: PGlite;

async function person(email: string, opts: { refCode?: string; referredBy?: string; ip: string; createdAt: string; confirmed: boolean; qualified?: boolean }): Promise<void> {
  const w = await pg.query<{ id: number }>(
    `insert into waitlist (email, country, deposit_size, ref_code, referred_by, ip_address, created_at, confirmed_at)
     values ($1, 'ES', 'ND', $2, $3, $4, $5, $6) returning id`,
    [email, opts.refCode ?? null, opts.referredBy ?? null, opts.ip, opts.createdAt, opts.confirmed ? opts.createdAt : null],
  );
  if (opts.qualified !== undefined) {
    await pg.query("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at, referral_qualified_at) values ($1, $2, 'x', now(), $3)", [
      w.rows[0]?.id, email, opts.qualified ? opts.createdAt : null,
    ]);
  }
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  await person('host@example.com', { refCode: 'HOST1', ip: '1.1.1.1', createdAt: '2026-11-01T10:00:00Z', confirmed: true });
  await person('valid@example.com', { referredBy: 'HOST1', ip: '2.2.2.2', createdAt: '2026-11-02T10:00:00Z', confirmed: true, qualified: true });
  await person('waiting@example.com', { referredBy: 'HOST1', ip: '3.3.3.3', createdAt: '2026-11-03T10:00:00Z', confirmed: true, qualified: false });
  await person('unconfirmed@example.com', { referredBy: 'HOST1', ip: '4.4.4.4', createdAt: '2026-11-03T11:00:00Z', confirmed: false });
  // Same IP as the host within 24 hours: a self-referral, never counted.
  await person('self@example.com', { referredBy: 'HOST1', ip: '1.1.1.1', createdAt: '2026-11-01T12:00:00Z', confirmed: true, qualified: true });
}, 60_000);

describe('referral counts', () => {
  it('counts registered (confirmed) and valid (qualified) invitations, without self-referrals', async () => {
    const { rows } = await pg.query<{ invited: number; registered: number }>(REFERRAL_STATS_SQL, ['HOST1']);
    expect(rows[0]).toMatchObject({ invited: 1, registered: 2 });
    expect(Object.keys(rows[0] ?? {})).not.toContain('email');
  });
});
