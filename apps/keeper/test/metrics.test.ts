// Phase 4 (SPEC.md): panel indicators by group, cohort and channel, CSV export and data deletion.
import { anonId, computeMetrics, deleteMyData, eventsCsv, getDemoProfile, loadParams } from '@n0loss/api/demo';
import type { Db, MetricsReport } from '@n0loss/api/demo';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, simulateCohort } from '../src/simulate.js';
import type { SimulationResult } from '../src/simulate.js';

const SALT = 'simulation-salt'; // the salt used by simulateCohort
let db: Db;
let sim: SimulationResult;
let report: MetricsReport;
const indicator = (id: string) => {
  const found = report.indicators.find(i => i.id === id);
  if (!found) throw new Error(`No indicator ${id}`);
  return found;
};

/** Last day of the reto with the current params (21 with v4). */
const LAST_DAY = loadParams().demo.days;

beforeAll(async () => {
  db = await createTestDatabase();
  sim = await simulateCohort({ db, startDate: '2027-02-15' });
  // The web app sends session_started; the simulation drives the API directly, so add them:
  // the league user returns on days 1, 7 and the last one (21), the control users only on day 1.
  for (const u of sim.users) {
    const days = u.group === 'league' ? [1, 7, LAST_DAY] : [1];
    for (const day of days) {
      await db.query("insert into product_events (anon_id, event, group_name, cohort_id, day) values ($1, 'session_started', $2, $3, $4)", [anonId(SALT, u.userId), u.group, sim.cohortId, day]);
    }
  }
  report = await computeMetrics(db, SALT);
}, 300_000);

describe('panel indicators', () => {
  it('splits users by group', () => {
    expect(report.users.league + report.users.control).toBe(3);
    expect(report.users.league).toBe(sim.users.filter(u => u.group === 'league').length);
  });

  it('computes retention from session_started on day n of the cohort, among consenting users', () => {
    expect(indicator('retention_d1').values).toEqual({ league: 1, control: 1 });
    expect(indicator('retention_d7').values).toEqual({ league: 1, control: 0 });
    const d30 = indicator('retention_d30');
    expect(d30.values).toEqual({ league: 1, control: 0 });
    expect(d30.status).toBe('green'); // league 100 points above control, threshold 8
  });

  it('computes compliance and savings rate from the stored results and movements', async () => {
    const rows = await db.query<{ group_name: string; share: number }>(
      `select p.group_name, avg(r.complied::int)::float as share from month_results r join participants p on p.id = r.participant_id
        where p.user_id is not null group by p.group_name`,
    );
    const complied = indicator('complied_days').values;
    for (const r of rows) expect(complied[r.group_name as 'league' | 'control']).toBeCloseTo(r.share, 12);
    const rate = indicator('savings_rate').values;
    expect(rate.league).toBeGreaterThan(0);
    expect(rate.league).toBeLessThanOrEqual(1);
  });

  it('evaluates the risk survey, ads and the funnel against the thresholds', async () => {
    expect(indicator('risk_understanding').status).toBe('green'); // everyone answered the 3 correctly
    // Ads per league user and closed day, against the stored ad views and results.
    const ads = await db.query<{ ads: number; days: number }>(
      "select (select count(*) from ad_views a join participants p on p.id = a.participant_id where a.completed and p.group_name = 'league' and p.user_id is not null)::int as ads, (select count(*) from month_results r join participants p on p.id = r.participant_id where p.group_name = 'league' and p.user_id is not null)::int as days",
    );
    const expected = (ads[0]?.ads ?? 0) / (ads[0]?.days ?? 1);
    expect(indicator('ads').values.league).toBeCloseTo(expected, 12);
    expect(indicator('ads').status).toBe(expected >= 0.8 ? 'green' : 'red');
    expect(indicator('start_to_first_deposit')).toMatchObject({ values: { all: 1 }, status: 'green' });
    expect(indicator('waitlist_to_demo').values.all).toBe(1); // 3 confirmed on the waitlist, 3 started
    expect(indicator('deposit_intent_share').status).toBe('na'); // nobody answered the final survey
    expect(report.funnel.byChannel).toEqual([{ channel: 'simulation', campaign: null, started: 3, firstPayroll: 3, firstDeposit: 3, day7: 3, day30: 3, betaIntent: 0 }]);
  });

  it('measures prize concentration over the whole league; no tie-break entries without points (v3)', () => {
    const concentration = indicator('concentration').values.league ?? -1;
    expect(concentration).toBeGreaterThan(0);
    expect(concentration).toBeLessThanOrEqual(1);
    // The simulated cohort plays params v3: prizes go by rung and turn, so there is no tie-break to measure.
    expect(indicator('tie_entries').values.league).toBeNull();
    expect(indicator('tie_entries').status).not.toBe('red');
  });

  it('filters by cohort and channel', async () => {
    expect((await computeMetrics(db, SALT, { channel: 'simulation' })).users).toEqual(report.users);
    expect((await computeMetrics(db, SALT, { channel: 'otro' })).users).toEqual({ league: 0, control: 0 });
    expect((await computeMetrics(db, SALT, { cohort: 999 })).users).toEqual({ league: 0, control: 0 });
    expect(report.channels).toEqual(['simulation']);
  });

  it('compares the anti-attack variants: the simulated cohort is number 1, odd, so it runs without the fixes', async () => {
    expect(report.cohorts[0]).toMatchObject({ seq: 1, antiAttack: false });
    const [withFixes, without] = report.experiment ?? [];
    expect(withFixes).toMatchObject({ antiAttack: true, cohorts: 0, users: 0 });
    expect(without).toMatchObject({ antiAttack: false, cohorts: 1, users: 3 });
    expect(without?.indicators.map(i => i.id)).toEqual(['retention_d7', 'retention_d30', 'complied_days', 'savings_rate', 'concentration', 'tie_entries', 'chain_members', 'chain_paid']);
    expect(without?.indicators.find(i => i.id === 'complied_days')?.values).toEqual(indicator('complied_days').values);
    expect(withFixes?.indicators.find(i => i.id === 'complied_days')?.values).toEqual({ league: null, control: null });
    // A filtered report does not repeat the comparison.
    expect((await computeMetrics(db, SALT, { cohort: 1 })).experiment).toBeUndefined();
  });

  it('counts real users in a chain at the cap and what they collected', async () => {
    const rows = await db.query<{ members: number; paid: number }>(
      `select count(distinct r.participant_id) filter (where r.chain is not null)::int as members,
              coalesce(sum((r.chain->>'payoutCents')::int), 0)::int as paid
         from month_results r join participants p on p.id = r.participant_id where p.user_id is not null and p.group_name = 'league'`,
    );
    expect(indicator('chain_members').values.league).toBe(rows[0]?.members);
    expect(indicator('chain_paid').values.league).toBe(rows[0]?.paid);
  });
});

describe('CSV export and data deletion', () => {
  it('exports every product event, without emails or user ids', async () => {
    const csv = await eventsCsv(db);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('id,anon_id,event,props,group,cohort,day,at');
    const count = (await db.query<{ n: number }>('select count(*)::int as n from product_events'))[0]?.n;
    expect(lines.length - 1).toBe(count);
    expect(csv).not.toContain('@example.com');
  });

  it('deletes profile, events and answers, and keeps the results anonymised', async () => {
    const user = sim.users[0];
    if (!user) throw new Error('No user');
    const profile = await getDemoProfile(db, user.userId);
    const deps = { db, now: () => new Date(), eventSalt: SALT, adminEmails: [] };
    await deleteMyData(deps, user.userId);
    expect(await getDemoProfile(db, user.userId)).toBeNull();
    expect((await db.query('select 1 from product_events where anon_id = $1', [anonId(SALT, user.userId)])).length).toBe(0);
    expect((await db.query('select 1 from survey_answers where user_id = $1', [user.userId])).length).toBe(0);
    const kept = await db.query<{ user_id: number | null; n: number }>(
      'select p.user_id, count(r.*)::int as n from participants p join month_results r on r.participant_id = p.id where p.id = $1 group by p.user_id', [profile?.participantId],
    );
    expect(kept).toEqual([{ user_id: null, n: LAST_DAY }]);
    await expect(deleteMyData(deps, user.userId)).rejects.toMatchObject({ status: 404 });
  });
});
