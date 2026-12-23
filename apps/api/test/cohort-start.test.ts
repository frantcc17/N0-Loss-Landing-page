// January cohort and badges (params v4, SPEC.md "Cohorte de enero" and "Estrellas e insignias").
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { awardEmbajadorBadges, badgesOf, reservationCount, sendStartEmails, spanishDate, startDateFor } from '../src/demo/cohort-start.js';
import { applyMigrations, pgliteDb } from '../src/demo/db.js';
import type { Db } from '../src/demo/db.js';
import { loadParams } from '../src/demo/params.js';
import { claimPayroll, getState, makeDeposit, startDemo } from '../src/demo/service.js';
import type { DemoDeps } from '../src/demo/service.js';
import { localMidnight } from '../src/demo/time.js';

const TZ = 'Europe/Madrid';
const HOUR = 3_600_000;
const madrid = (date: string, hours: number): Date => new Date(localMidnight(date, TZ).getTime() + hours * HOUR);

let db: Db;
let now = madrid('2026-12-23', 10);
const deps = (): DemoDeps => ({ db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => '1' });

async function account(email: string, opts: { confirmed?: boolean; refCode?: string; referredBy?: string } = {}): Promise<number> {
  const w = await db.query<{ id: number }>(
    "insert into waitlist (email, country, deposit_size, confirmed_at, ref_code, referred_by) values ($1, 'ES', 'ND', now(), $2, $3) returning id",
    [email, opts.refCode ?? null, opts.referredBy ?? null],
  );
  const a = await db.query<{ id: number }>(
    "insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', $3) returning id",
    [w[0]?.id, email, opts.confirmed === false ? null : new Date()],
  );
  return Number(a[0]?.id);
}

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
}, 60_000);

describe('the joint start of 1 January', () => {
  let early = 0;
  let unconfirmed = 0;

  it('reads the date from params v4 and writes it in Spanish', () => {
    expect(loadParams().demo.scheduledStart).toBe('2027-01-01');
    expect(spanishDate('2027-01-01')).toBe('1 de enero');
    expect(startDateFor(loadParams(), madrid('2026-12-31', 23.9))).toBe('2027-01-01');
    expect(startDateFor(loadParams(), madrid('2027-01-01', 0.1))).toBe('2027-01-01');
    expect(startDateFor(loadParams(), madrid('2027-01-05', 9))).toBe('2027-01-05');
  });

  it('before the date, starting reserves a place in the cohort of 1 January', async () => {
    early = await account('early@example.com');
    const res = await startDemo(deps(), early, { objectiveCents: 3000, consentMetrics: true });
    expect(res).toMatchObject({ startsOn: '2027-01-01', reserved: true, day: 1 });
    const state = await getState(deps(), early);
    expect(state).toMatchObject({ reserved: true, startsOn: '2027-01-01', objectiveCents: 3000, rules: { days: 21, model: 'quarterly' } });
    expect(state).not.toHaveProperty('accountCents');
  });

  it('nothing moves before the start: payroll and deposits answer that it has not started', async () => {
    await expect(claimPayroll(deps(), early)).rejects.toMatchObject({ status: 409, code: 'not_started', message: 'Tu reto empieza el 1 de enero.' });
    await expect(makeDeposit(deps(), early, 1000)).rejects.toMatchObject({ code: 'not_started' });
  });

  it('the public counter counts confirmed accounts with a place, and nothing once the date has passed', async () => {
    unconfirmed = await account('unconfirmed@example.com', { confirmed: false });
    await startDemo(deps(), unconfirmed, { objectiveCents: 3000, consentMetrics: true });
    expect(await reservationCount(db, now)).toEqual({ startsOn: '2027-01-01', count: 1 });
    expect(await reservationCount(db, madrid('2027-01-01', 0.1))).toEqual({ startsOn: null, count: 0 });
  });

  it('on 1 January the reto starts: the state is the normal one and the payroll pays', async () => {
    now = madrid('2027-01-01', 0.1);
    const state = await getState(deps(), early);
    expect(state).not.toHaveProperty('reserved');
    expect(state).toMatchObject({ day: 1, objectiveCents: 3000 });
    expect(await claimPayroll(deps(), early)).toMatchObject({ accountCents: expect.any(Number) });
  });

  it('who starts on 1 January or later starts at once, as before', async () => {
    const onTheDay = await account('day1@example.com');
    expect(await startDemo(deps(), onTheDay, { objectiveCents: 3000, consentMetrics: true })).toMatchObject({ startsOn: '2027-01-01', reserved: false });
    now = madrid('2027-01-03', 9);
    const later = await account('later@example.com');
    expect(await startDemo(deps(), later, { objectiveCents: 3000, consentMetrics: true })).toMatchObject({ startsOn: '2027-01-03', reserved: false });
  });

  it('«Hoy empieza tu reto» goes once to each reservation, never to who started on the day, and a failed send is retried', async () => {
    now = madrid('2027-01-01', 0.1);
    const sent: string[] = [];
    let fail = true;
    const send = async (e: { email: string; startDate: string }): Promise<void> => {
      if (e.email === 'unconfirmed@example.com' && fail) {
        fail = false;
        throw new Error('Resend down');
      }
      sent.push(`${e.email} ${e.startDate}`);
    };
    expect(await sendStartEmails(db, now, send)).toEqual({ sent: 1, failed: 1 });
    expect(await sendStartEmails(db, now, send)).toEqual({ sent: 1, failed: 0 });
    expect(await sendStartEmails(db, now, send)).toEqual({ sent: 0, failed: 0 });
    expect(sent.sort()).toEqual(['early@example.com 2027-01-01', 'unconfirmed@example.com 2027-01-01']);
  });

  it('the email says the reto starts today and links to /reto, with no real money', () => {
    const mail = createRequire(import.meta.url)('../mail.js') as { retoStartEmail: () => { subject: string; html: string; text: string } };
    const email = mail.retoStartEmail();
    expect(email.subject).toBe('Hoy empieza tu reto');
    expect(email.text).toContain('/reto');
    expect(`${email.html}${email.text}`).not.toMatch(/garantizad|sin riesgo|ganancias|invierte ya/i);
  });
});

describe('badges', () => {
  it('Embajador goes to the inviter once the invitee has complied 3 months, once per invitee', async () => {
    const host = await account('host@example.com', { refCode: 'HOSTX' });
    const guest = await account('guest@example.com', { referredBy: 'HOSTX' });
    await startDemo(deps(), guest, { objectiveCents: 3000, consentMetrics: true });
    const p = (await db.query<{ id: string; cohort_id: string }>('select id, cohort_id from participants where user_id = $1', [guest]))[0];
    const month = (day: number, complied: boolean) => db.query(
      `insert into month_results (participant_id, day, net_cents, savings_cents, complied, pts_constancy, pts_improvement, pts_streak, pts_total)
       values ($1, $2, 0, 0, $3, 0, 0, 0, 0)`,
      [p?.id, day, complied],
    );
    await month(1, true);
    await month(2, false);
    await month(3, true);
    expect(await awardEmbajadorBadges(db, String(p?.cohort_id), 3, now)).toBe(0);
    await month(4, true);
    expect(await awardEmbajadorBadges(db, String(p?.cohort_id), 3, now)).toBe(1);
    expect(await awardEmbajadorBadges(db, String(p?.cohort_id), 3, now)).toBe(0);
    expect(await badgesOf(db, host, [])).toEqual({ fundador: false, embajador: 1 });
    expect(await badgesOf(db, guest, ['founder'])).toEqual({ fundador: true, embajador: 0 });
  });
});
