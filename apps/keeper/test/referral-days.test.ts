// Valid invitations end to end: the nightly close counts the days the invited person saved, and the
// seventh makes the invitation count in the figures of whoever invited.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REFERRAL_DAYS_REQUIRED, claimPayroll, localMidnight, makeDeposit, recordChallengeDays, startDemo } from '@n0loss/api/demo';
import type { Db, DemoDeps } from '@n0loss/api/demo';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const require = createRequire(import.meta.url);
const { REFERRAL_STATS_SQL, REFERRAL_PERIODS_REQUIRED } = require('../../api/referrals.js') as { REFERRAL_STATS_SQL: string; REFERRAL_PERIODS_REQUIRED: number };
const HOUR = 3_600_000;
const at = (day: number, hours: number): Date => new Date(localMidnight('2027-02-15', 'Europe/Madrid').getTime() + (day - 1) * 24 * HOUR + hours * HOUR);

let db: Db;
let deps: DemoDeps;
let host = 0;
let saver = 0;
let visitor = 0;
let now = at(1, 10);
const invited = async (): Promise<number> => Number((await db.query<{ invited: number }>(REFERRAL_STATS_SQL, ['HOSTCODE']))[0]?.invited);
const daysOf = async (id: number): Promise<number> => Number((await db.query<{ n: number }>('select count(*)::int as n from challenge_period_days where account_id = $1', [id]))[0]?.n);

/** The saver saves (except on day 3), the visitor only enters, and the night closes the day. */
async function playDay(day: number): Promise<void> {
  now = at(day, 10);
  for (const id of [saver, visitor]) await claimPayroll(deps, id);
  if (day !== 3) {
    await makeDeposit(deps, saver, 1000);
    await makeDeposit(deps, saver, 1000);
  }
  now = at(day + 1, 0.1);
  await runNightlyClose(db, now);
}

beforeAll(async () => {
  db = await createTestDatabase();
  [host = 0, visitor = 0, saver = 0] = await createAccounts(db, 3);
  await db.query("update waitlist set ref_code = 'HOSTCODE' where id = (select waitlist_id from account_users where id = $1)", [host]);
  await db.query("update waitlist set referred_by = 'HOSTCODE' where id in (select waitlist_id from account_users where id in ($1, $2))", [visitor, saver]);
  deps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => '1' };
  for (const id of [saver, visitor]) await startDemo(deps, id, { objectiveCents: 3000, consentMetrics: false });
}, 120_000);

describe('valid invitations', () => {
  it('the API and the close ask for the same number of days', () => {
    expect(REFERRAL_DAYS_REQUIRED).toBe(REFERRAL_PERIODS_REQUIRED);
  });

  it('count when the invited person has saved on seven closed days, not before', async () => {
    for (let day = 1; day <= 7; day += 1) await playDay(day);
    expect(await daysOf(saver)).toBe(6);
    expect(await invited()).toBe(0);
    now = at(8, 10);
    await makeDeposit(deps, saver, 1000).catch(() => undefined);
    await recordChallengeDays(db, now);
    expect(await daysOf(saver), 'the open day does not count yet').toBe(6);
    await playDay(8);
    expect(await daysOf(saver)).toBe(7);
    expect(await invited()).toBe(1);
  }, 120_000);

  it('entering without saving does not count', async () => {
    expect(await daysOf(visitor)).toBe(0);
  });

  it('gives the Fundador edition once, and repeating changes nothing', async () => {
    const read = () => db.query('select id, referral_qualified_at, founder_testnet_edition from account_users order by id');
    const before = await read();
    expect(before.map(r => r.founder_testnet_edition)).toEqual([null, null, 1]);
    await recordChallengeDays(db, at(9, 1));
    expect(await read()).toEqual(before);
  });

  it('the dates are the real ones of the reto', async () => {
    const rows = await db.query<{ d: string }>('select period_date::text as d from challenge_period_days where account_id = $1 order by 1', [saver]);
    expect(rows.map(r => r.d)).toEqual(['2027-02-15', '2027-02-16', '2027-02-18', '2027-02-19', '2027-02-20', '2027-02-21', '2027-02-22']);
  });

  it('no endpoint lets a browser add days by itself', () => {
    expect(readFileSync(join(import.meta.dirname, '..', '..', 'api', 'app.js'), 'utf8')).not.toContain('/account/challenge/period');
  });
});
