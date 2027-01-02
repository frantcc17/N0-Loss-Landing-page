// Premio fundador (SPEC.md; founderPot in the code): real rewarded ads in both groups, the 7-active-day requirement and the
// amount published by an admin.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDb } from '../src/demo/db.js';
import type { Db } from '../src/demo/db.js';
import { loadParams } from '../src/demo/params.js';
import { assignGroup, claimPayroll, completeAd, demoContext, founderPotView, getAdminMetrics, getState, makeDeposit, setFounderPot, startAd, startDemo } from '../src/demo/service.js';
import type { DemoDeps } from '../src/demo/service.js';
import { localMidnight } from '../src/demo/time.js';

let db: Db;
let now = new Date(localMidnight('2027-02-15', 'Europe/Madrid').getTime() + 10 * 3_600_000);
let league = 0;
let control = 0;
let seed = '1';
const base = (): DemoDeps => ({ db, now: () => now, eventSalt: 's', adminEmails: ['boss@n0loss.com'], newSeed: () => seed });
const real = (): DemoDeps => ({ ...base(), adProvider: { kind: 'ad_manager', unitPath: '/123/n0loss_reto', cmpPublisherId: 'pub-1' } });

async function account(email: string): Promise<number> {
  const w = await db.query<{ id: number }>("insert into waitlist (email, country, deposit_size, confirmed_at) values ($1, 'ES', 'ND', now()) returning id", [email]);
  return Number((await db.query<{ id: number }>("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', now()) returning id", [w[0]?.id, email]))[0]?.id);
}

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
  const a = await account('l@example.com');
  const b = await account('c@example.com');
  const params = loadParams();
  for (let s = 1; ; s += 1) {
    if (assignGroup(String(s), a, params, 5000) === 'league' && assignGroup(String(s), b, params, 5000) === 'control') {
      seed = String(s);
      break;
    }
  }
  [league, control] = [a, b];
  await startDemo({ ...base(), controlShareBps: 5000 }, league, { objectiveCents: 3000, consentMetrics: false });
  await startDemo({ ...base(), controlShareBps: 5000 }, control, { objectiveCents: 3000, consentMetrics: false });
}, 60_000);

describe('videos of the reto (N0Loss income) and the Premio fundador', () => {
  it('the control group watches videos too; with params v4 no video adds to the test pool', async () => {
    for (const [user, pool] of [[league, 0], [control, 0]] as const) {
      await startAd(base(), user, 'v1');
      now = new Date(now.getTime() + 16_000);
      expect(await completeAd(base(), user, 'v1')).toMatchObject({ poolCents: pool });
    }
  });

  it('real rewarded ads need 5 seconds instead of the simulated 15, and the rules say which one runs', async () => {
    expect(await startAd(real(), league, 'v2')).toMatchObject({ minSeconds: 5 });
    now = new Date(now.getTime() + 3_000);
    await expect(completeAd(real(), league, 'v2')).rejects.toMatchObject({ code: 'ad_too_short' });
    now = new Date(now.getTime() + 3_000);
    await completeAd(real(), league, 'v2');
    expect((await getState(real(), control)).rules).toMatchObject({ adSeconds: 5, adProvider: { kind: 'ad_manager', unitPath: '/123/n0loss_reto' } });
    expect((await getState(base(), control)).rules).toMatchObject({ adSeconds: 15, adProvider: null });
  });
});

describe('who qualifies', () => {
  it('needs 7 real days with savings: neither the payroll nor the videos count; the state shows the progress in both groups', async () => {
    const view = async (user: number) => founderPotView(base(), await demoContext(base(), user));
    expect(await view(control)).toMatchObject({ activeDays: 0, requiredActiveDays: 7, eligible: false, myViews: 1, totalViews: 3, amountCents: null });
    // Neither the video of day 1 nor the payrolls count: it takes seven days with a deposit each.
    for (let day = 2; day <= 8; day += 1) {
      await db.query('update cohorts set current_day = $1', [day]);
      now = new Date(now.getTime() + 86_400_000);
      await claimPayroll(base(), control);
      expect(await view(control)).toMatchObject({ activeDays: day - 2, eligible: false });
      await makeDeposit(base(), control, 1000);
      await makeDeposit(base(), control, 1000); // Twice in a day is still one day.
    }
    expect(await view(control)).toMatchObject({ activeDays: 7, eligible: true });
    expect((await getState(base(), control)).founderPot).toMatchObject({ eligible: true });
  });
});

describe('the published amount', () => {
  it('only admins publish it, it must be valid, and the latest one is shown', async () => {
    await expect(setFounderPot(base(), 'l@example.com', { amountCents: 100 })).rejects.toMatchObject({ status: 403 });
    await expect(setFounderPot(base(), 'boss@n0loss.com', { amountCents: -1 })).rejects.toMatchObject({ code: 'amount' });
    await setFounderPot(base(), 'boss@n0loss.com', { amountCents: 1500, asOf: '2027-02-19', note: 'Primer pago' });
    await setFounderPot(base(), 'boss@n0loss.com', { amountCents: 4200, asOf: '2027-03-01' });
    expect(await founderPotView(base(), await demoContext(base(), league))).toMatchObject({ amountCents: 4200, asOf: '2027-03-01', note: null });
    const report = await getAdminMetrics(base(), 'boss@n0loss.com');
    expect(report.founderPot).toMatchObject({ amountCents: 4200, totalViews: 3, qualified: 1, requiredActiveDays: 7 });
  });
});

describe('team accounts', () => {
  it('the state says when the account is the team\'s, so the web can explain why it never aspires', async () => {
    const boss = await account('boss@n0loss.com');
    await startDemo({ ...base(), controlShareBps: 5000 }, boss, { objectiveCents: 3000, consentMetrics: false }, 'boss@n0loss.com');
    expect(await getState(base(), boss)).toMatchObject({ teamAccount: true });
    expect(await getState(base(), league)).toMatchObject({ teamAccount: false });
  });
});
