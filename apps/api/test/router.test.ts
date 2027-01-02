// HTTP tests of the demo routes (SPEC.md, "API"): authentication, validation and rules.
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

const TZ = 'Europe/Madrid';
let now = new Date(localMidnight('2027-02-15', TZ).getTime() + 10 * 3_600_000);
let db: Db;
let base = '';
let server: ReturnType<express.Express['listen']>;
let league = 0;
let control = 0;
let seed = '1';

async function account(email: string): Promise<number> {
  const w = await db.query<{ id: number }>("insert into waitlist (email, country, deposit_size, confirmed_at) values ($1, 'ES', 'ND', now()) returning id", [email]);
  const a = await db.query<{ id: number }>("insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', now()) returning id", [w[0]?.id, email]);
  return Number(a[0]?.id);
}

async function call(method: string, path: string, user: number | null, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(user ? { 'x-test-user': String(user) } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  db = pgliteDb(pg);
  await applyMigrations(db);
  const a = await account('a@example.com');
  const b = await account('admin@example.com');
  // A seed that puts the first user in the league and the second in control.
  const params = loadParams();
  for (let s = 1; ; s += 1) {
    if (assignGroup(String(s), a, params, 5000) === 'league' && assignGroup(String(s), b, params, 5000) === 'control') {
      seed = String(s);
      break;
    }
  }
  league = a;
  control = b;
  const emails = new Map([[a, 'a@example.com'], [b, 'admin@example.com']]);
  const app = express();
  app.use(createDemoRouter({
    db, now: () => now, eventSalt: 'salt', adminEmails: ['ADMIN@example.com'], newSeed: () => seed, controlShareBps: 5000,
    authenticate: async req => {
      const id = Number(req.header('x-test-user'));
      return emails.has(id) ? { userId: id, email: emails.get(id) ?? '' } : null;
    },
  }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(() => {
  server.close();
});

describe('demo routes', () => {
  it('answers the public reservations counter without a session (nothing to count after 1 January)', async () => {
    expect((await call('GET', '/demo/reservations', null)).json).toEqual({ ok: true, startsOn: null, count: 0 });
  });

  it('requires a session and a started demo', async () => {
    expect((await call('GET', '/demo/state', null)).status).toBe(401);
    expect((await call('GET', '/demo/state', league)).json.code).toBe('no_demo');
  });

  it('starts once, with a valid objective and consent', async () => {
    expect((await call('POST', '/demo/start', league, { objectiveCents: 2000, consentMetrics: true })).status).toBe(422);
    expect((await call('POST', '/demo/start', league, { objectiveCents: 3000 })).json.code).toBe('consent');
    const ok = await call('POST', '/demo/start', league, { objectiveCents: 3000, consentMetrics: true });
    expect(ok.json).toMatchObject({ ok: true, group: 'league', day: 1 });
    expect((await call('POST', '/demo/start', league, { objectiveCents: 3000, consentMetrics: true })).status).toBe(409);
    expect((await call('POST', '/demo/start', control, { objectiveCents: 4000, consentMetrics: false })).json.group).toBe('control');
  });

  it('pays the payroll once a day and moves money between Cuenta and Ahorro', async () => {
    expect((await call('POST', '/demo/deposit', league, { amountCents: 100 })).json.code).toBe('insufficient_account');
    expect((await call('POST', '/demo/payroll', league)).json).toMatchObject({ accountCents: 10000, bonusCents: 0 });
    expect((await call('POST', '/demo/payroll', league)).json.code).toBe('payroll_claimed');
    expect((await call('POST', '/demo/deposit', league, { amountCents: -5 })).status).toBe(422);
    const dep = await call('POST', '/demo/deposit', league, { amountCents: 4000 });
    expect(dep.json).toMatchObject({ accountCents: 6000, savingsCents: 4000, netTodayCents: 4000, objectiveReached: true });
    expect((await call('POST', '/demo/withdraw', league, { amountCents: 5000 })).json.code).toBe('insufficient_savings');
    const out = await call('POST', '/demo/withdraw', league, { amountCents: 500, reason: 'Prueba' });
    expect(out.json).toMatchObject({ accountCents: 6500, savingsCents: 3500, netTodayCents: 3500 });
  });

  it('lists the participant\'s own movements, newest first, for both groups', async () => {
    expect((await call('GET', '/demo/movements', null)).status).toBe(401);
    const res = await call('GET', '/demo/movements', league);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ ok: true, testnet: false, stellarAccount: null });
    const moves = res.json.movements as { kind: string; cents: number; reason: string | null; day: number; txHash: string | null; occurredAt: string }[];
    // The test clock does not move between these three operations, so only their set is fixed here.
    expect(moves.map(m => `${m.kind}:${m.cents}`).sort()).toEqual(['deposit:4000', 'payroll:10000', 'withdrawal:500']);
    expect(moves.find(m => m.kind === 'withdrawal')).toMatchObject({ day: 1, reason: 'Prueba', txHash: null });
    for (const m of moves) expect(Number.isNaN(Date.parse(m.occurredAt))).toBe(false);
    const other = await call('GET', '/demo/movements', control);
    expect(other.status).toBe(200);
    expect(other.json.movements).toEqual([]);
  });

  it('applies objective increases now and decreases from the next day', async () => {
    expect((await call('PUT', '/demo/objective', league, { objectiveCents: 1000 })).status).toBe(422);
    expect((await call('PUT', '/demo/objective', league, { objectiveCents: 5000 })).json).toMatchObject({ objectiveCents: 5000, objectiveNextCents: null });
    expect((await call('PUT', '/demo/objective', league, { objectiveCents: 3000 })).json).toMatchObject({ objectiveCents: 5000, objectiveNextCents: 3000 });
  });

  it('counts an ad only after 15 seconds and at most 3 a day', async () => {
    expect((await call('POST', '/demo/ads/x/complete', league)).json.code).toBe('ad_not_started');
    for (let i = 0; i < 3; i += 1) {
      await call('POST', `/demo/ads/a${i}/start`, league);
      expect((await call('POST', `/demo/ads/a${i}/complete`, league)).json.code).toBe('ad_too_short');
      now = new Date(now.getTime() + 15_000);
      // params v4: videos are N0Loss income and add nothing to the test pool.
      expect((await call('POST', `/demo/ads/a${i}/complete`, league)).json).toMatchObject({ ok: true, adsRemaining: 2 - i, poolCents: 0 });
    }
    expect((await call('POST', '/demo/ads/a9/start', league)).json.code).toBe('ads_limit');
  });

  it('hides everything of the league from the control group', async () => {
    expect((await call('GET', '/demo/league', control)).status).toBe(403);
    // Videos are for both groups: they are N0Loss income and count as activity for the Premio fundador (SPEC.md); only the league is hidden.
    expect((await call('POST', '/demo/ads/a/start', control)).status).toBe(200);
    const state = await call('GET', '/demo/state', control);
    expect(state.json.group).toBe('control');
    expect(state.json).not.toHaveProperty('provisional');
    expect(state.json).not.toHaveProperty('emblems');
  });

  it('shows the provisional quarter of the league (params v3) without anyone\'s email', async () => {
    const res = await call('GET', '/demo/league', league);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ model: 'quarterly', day: 1, quarter: 1, monthInQuarter: 1, monthsPerQuarter: 3, closeDay: 3, league: { name: 'Liga inicial', slotsBps: 3000 } });
    // The 100 simulated participants of «Llega en el mes 13» are not active yet: 30% of 900.
    expect(res.json.projection).toMatchObject({ active: 900, baseSlots: 270 });
    expect((res.json.projection as { rungs: unknown[] }).rungs).toHaveLength(4);
    expect(res.json.you).toMatchObject({ streak: expect.any(Number), quartersWithoutPrize: 0 });
    expect(res.json.sponsor).toMatchObject({ name: 'Patrocinador de prueba', buysSlots: true });
    expect(JSON.stringify(res.json)).not.toContain('@example.com');
    const state = await call('GET', '/demo/state', league);
    expect(state.json).toMatchObject({ day: 1, payrollClaimed: true, adsRemaining: 0, calendarChallenge: 'Cuesta de enero', cohortSeq: 1, stars: {} });
    expect(state.json.rules).toMatchObject({ model: 'quarterly', annualYieldBps: 300, payrollCents: 10000, capCents: 100000, maxAdsPerDay: 3, adSeconds: 15, participantsPerLeague: 1000 });
    expect((state.json.rules as { quarterly: { monthsPerQuarter: number } }).quarterly.monthsPerQuarter).toBe(3);
    expect(state.json.pendingSurveys).toEqual([1]);
  });

  it('only covers the expense on its day (day 7 with params v4), once, from Cuenta and Ahorro', async () => {
    expect((await call('POST', '/demo/shock/resolve', league, { fromSavingsCents: 0 })).json.code).toBe('no_shock');
    await db.query('update cohorts set current_day = 7');
    expect((await call('POST', '/demo/shock/resolve', league, { fromSavingsCents: 999999 })).status).toBe(422);
    // Jumping straight to day 7 leaves no closed savings, so the account pays all 60 nEUR.
    const ok = await call('POST', '/demo/shock/resolve', league, { fromSavingsCents: 0 });
    expect(ok.json).toMatchObject({ accountCents: 6500 - 6000 });
    expect((await call('POST', '/demo/shock/resolve', league, { fromSavingsCents: 0 })).json.code).toBe('shock_resolved');
    await db.query('update cohorts set current_day = 1');
  });

  it('answers 409 while the day is being closed', async () => {
    const cohort = (await db.query<{ id: string }>('select id from cohorts'))[0]?.id;
    await db.query("insert into close_runs (cohort_id, day, status) values ($1, 1, 'running')", [cohort]);
    expect((await call('POST', '/demo/deposit', league, { amountCents: 100 })).json.code).toBe('closing');
    await db.query('delete from close_runs');
  });

  it('accepts surveys only on survey days that have arrived', async () => {
    expect((await call('POST', '/demo/survey', league, { day: 2, answers: { x: 'y' } })).json.code).toBe('survey_day');
    expect((await call('POST', '/demo/survey', league, { day: 18, answers: { custody: 'n0loss' } })).json.code).toBe('survey_not_open');
    // Day 22 was the risk survey with 30 days; with 21 days (params v4) there is none that day.
    expect((await call('POST', '/demo/survey', league, { day: 22, answers: { custody: 'n0loss' } })).json.code).toBe('survey_day');
    expect((await call('POST', '/demo/survey', league, { day: 1, answers: { monthly_savings: '0-50', nope: 'x' } })).json).toMatchObject({ saved: 1 });
  });

  it('accepts only allowed events, at most 50, and none without consent', async () => {
    expect((await call('POST', '/events', league, { events: [{ event: 'league_viewed' }, { event: 'hack' }] })).json).toMatchObject({ accepted: 1, rejected: 1 });
    expect((await call('POST', '/events', league, { events: Array.from({ length: 51 }, () => ({ event: 'howto_viewed' })) })).status).toBe(413);
    expect((await call('POST', '/events', control, { events: [{ event: 'howto_viewed' }] })).json).toMatchObject({ accepted: 0 });
    const ids = await db.query<{ anon_id: string }>('select distinct anon_id from product_events');
    expect(ids).toHaveLength(1); // only the user who consented
  });

  it('serves results and verification only for closed days', async () => {
    expect((await call('GET', '/demo/results/1', league)).json.code).toBe('not_closed');
    expect((await call('GET', '/verify/1/1', null)).json.code).toBe('not_closed');
    expect((await call('GET', '/verify/999/1', null)).status).toBe(404);
    expect((await call('GET', '/verify/not-a-uuid/1', null)).status).toBe(404);
  });

  it('restricts the admin metrics to ADMIN_EMAILS', async () => {
    expect((await call('GET', '/admin/metrics', league)).status).toBe(403);
    const res = await call('GET', '/admin/metrics', control);
    expect(res.status).toBe(200);
    expect(res.json).toHaveProperty('cohorts');
  });
});

describe('DEMO_ENABLED switch', () => {
  it('refuses new participants when the demo is not open', async () => {
    const { startDemo, DemoError } = await import('../src/demo/service.js');
    const userId = await account('closed@example.com');
    await expect(startDemo({ db, now: () => now, eventSalt: 's', adminEmails: [], startEnabled: false }, userId, { objectiveCents: 3000, consentMetrics: true }))
      .rejects.toMatchObject({ status: 403, code: 'demo_closed' });
    expect(DemoError).toBeDefined();
  });
});
