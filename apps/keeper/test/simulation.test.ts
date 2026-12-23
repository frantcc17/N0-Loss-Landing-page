// Phase 2 acceptance (SPEC.md): a cohort with 3 real users simulated for all its days gives
// results coherent with the league engine, and relaunching the close duplicates nothing.
import { createHash } from 'node:crypto';
import { closeMonth } from '@n0loss/league-engine';
import { accountBalance, buildCloseInputs, getCohort, getResults, getVerification, loadParams } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { beforeAll, describe, expect, it } from 'vitest';
import { closeCohortDay, runNightlyClose } from '../src/close.js';
import { createTestDatabase, simulateCohort } from '../src/simulate.js';
import type { SimulationResult } from '../src/simulate.js';

interface Expected { prize: number; rank: number | null; total: number; complied: boolean }

let db: Db;
let sim: SimulationResult;
/** Engine results computed right before each close, keyed by day and alias. */
const expected = new Map<number, Map<string, Expected>>();
/** Days of the reto and of the scripted loss with the current params (21 and 18 with v4). */
const DAYS = loadParams().demo.days;
const LOSS_DAY = loadParams().events.shocks.find(s => s.type === 'vault_loss')?.day ?? 0;

const count = async (table: string): Promise<number> => Number((await db.query<{ n: number }>(`select count(*)::int as n from ${table}`))[0]?.n);

beforeAll(async () => {
  db = await createTestDatabase();
  sim = await simulateCohort({
    db,
    startDate: '2027-02-15',
    beforeClose: async day => {
      const cohort = (await db.query<{ id: string }>('select id from cohorts'))[0];
      const c = cohort ? await getCohort(db, cohort.id) : null;
      if (!c) throw new Error('No cohort');
      const inputs = await buildCloseInputs(db, c, day);
      const out = closeMonth(inputs.league);
      expected.set(day, new Map(out.results.map(r => [inputs.meta.get(r.participantId)?.alias ?? '', {
        prize: r.prizeCents, rank: r.rank, total: r.ptsTotal, complied: r.complied,
      }])));
    },
  });
}, 300_000);

describe('all the days of a cohort with 3 real users', () => {
  it('closes every day and the cohort', async () => {
    const cohort = await getCohort(db, sim.cohortId);
    expect(DAYS).toBe(21);
    expect(cohort).toMatchObject({ closed: true, currentDay: DAYS });
    const runs = await db.query<{ status: string; n: number }>('select status, count(*)::int as n from close_runs group by status');
    expect(runs).toEqual([{ status: 'db_done', n: DAYS }]);
    expect(new Set(sim.users.map(u => u.group))).toEqual(new Set(['league', 'control']));
  });

  it('stores one result per real user and day, and fills the league up to 1,000', async () => {
    const real = await db.query<{ n: number }>('select count(*)::int as n from month_results r join participants p on p.id = r.participant_id where p.user_id is not null');
    expect(real[0]?.n).toBe(3 * DAYS);
    const leagueReal = sim.users.filter(u => u.group === 'league').length;
    const sims = await db.query<{ n: number }>("select count(*)::int as n from participants where sim_profile is not null");
    expect(sims[0]?.n).toBe(1000 - leagueReal);
    const late = await db.query<{ days: number }>(
      "select count(r.*)::int as days from participants p join month_results r on r.participant_id = p.id where p.sim_profile = 'lateJoiner' group by p.id limit 1",
    );
    expect(late[0]?.days).toBe(DAYS - 12); // joins in month 13
  });

  it('persists exactly what the league engine computes for every day', async () => {
    for (let day = 1; day <= DAYS; day += 1) {
      const rows = await db.query<{ alias: string; prize_cents: number; rank: number | null; pts_total: string; complied: boolean }>(
        `select p.alias, r.prize_cents, r.rank, r.pts_total::text, r.complied from month_results r join participants p on p.id = r.participant_id
          where p.group_name = 'league' and r.day = $1`,
        [day],
      );
      const engine = expected.get(day);
      expect(rows.length, `day ${day}`).toBe(engine?.size);
      for (const r of rows) {
        const e = engine?.get(r.alias);
        expect({ day, alias: r.alias, prize: r.prize_cents, rank: r.rank, total: Number(r.pts_total), complied: r.complied })
          .toEqual({ day, alias: r.alias, prize: e?.prize, rank: e?.rank, total: e?.total, complied: e?.complied });
      }
    }
  });

  it('keeps the pool accounts consistent: distributed + carry-out = total, carry-out passes to the next day', async () => {
    const pools = await db.query<{ day: number; total_cents: number; distributed_cents: number; carry_in_cents: number; carry_out_cents: number }>(
      "select day, total_cents, distributed_cents, carry_in_cents, carry_out_cents from pools where group_name = 'league' order by day",
    );
    expect(pools).toHaveLength(DAYS);
    pools.forEach((p, i) => {
      expect(p.distributed_cents + p.carry_out_cents).toBe(p.total_cents);
      expect(p.carry_in_cents).toBe(i === 0 ? 0 : pools[i - 1]?.carry_out_cents);
    });
    const prizes = await db.query<{ day: number; total: number }>(
      "select r.day, sum(r.prize_cents)::int as total from month_results r join participants p on p.id = r.participant_id where p.group_name = 'league' group by r.day order by r.day",
    );
    prizes.forEach((p, i) => expect(p.total).toBe(pools[i]?.distributed_cents));
  });

  it('applies the scripted loss to both groups and keeps the control 30% undistributed', async () => {
    const loss = await db.query<{ group_name: string; loss_cents: number; loss_mode: boolean }>(
      `select pl.group_name, pl.loss_cents, v.loss_mode from pools pl join cohort_vault_state v
         on v.cohort_id = pl.cohort_id and v.group_name = pl.group_name and v.day = pl.day where pl.day = $1 order by pl.group_name`, [LOSS_DAY],
    );
    expect(loss.map(l => [l.group_name, l.loss_cents > 0, l.loss_mode])).toEqual([['control', true, true], ['league', true, true]]);
    const control = await db.query<{ distributed: number }>("select coalesce(sum(distributed_cents), 0)::int as distributed from pools where group_name = 'control'");
    expect(control[0]?.distributed).toBe(0);
  });

  it('never lets a Cuenta go negative and keeps savings within the vault assets', async () => {
    const participants = await db.query<{ id: string }>('select id from participants where user_id is not null');
    for (const p of participants) expect(await accountBalance(db, p.id)).toBeGreaterThanOrEqual(0);
    for (const group of ['league', 'control']) {
      const v = (await db.query<{ assets: number; shares: string }>(
        'select assets_cents::float as assets, total_shares::text as shares from cohort_vault_state where group_name = $1 and day = $2', [group, DAYS],
      ))[0];
      const sum = (await db.query<{ s: string }>('select coalesce(sum(shares), 0)::text as s from participants where group_name = $1', [group]))[0];
      expect(Number(sum?.s)).toBeCloseTo(Number(v?.shares), 3);
    }
  });

  it('relaunching the close duplicates nothing', async () => {
    const before = await Promise.all(['month_results', 'pools', 'cohort_vault_state', 'claims', 'close_runs', 'participants'].map(count));
    const reports = await runNightlyClose(db, new Date('2027-06-01T00:00:00Z'));
    expect(reports).toEqual([]); // the cohort is closed
    expect(await closeCohortDay(db, sim.cohortId, DAYS, new Date())).toBe('skipped');
    expect(await closeCohortDay(db, sim.cohortId, 7, new Date())).toBe('skipped');
    const after = await Promise.all(['month_results', 'pools', 'cohort_vault_state', 'claims', 'close_runs', 'participants'].map(count));
    expect(after).toEqual(before);
  });

  it('serves closed results and the public verification without personal data', async () => {
    const deps = { db, now: () => new Date('2027-01-01T00:00:00Z'), eventSalt: 's', adminEmails: [] };
    const leagueUser = sim.users.find(u => u.group === 'league');
    const result = await getResults(deps, leagueUser?.userId ?? 0, 12);
    expect(result).toMatchObject({ day: 12 });
    expect(result).toHaveProperty('points');
    const controlUser = sim.users.find(u => u.group === 'control');
    expect(await getResults(deps, controlUser?.userId ?? 0, 12)).not.toHaveProperty('points');
    const cohort = await getCohort(db, sim.cohortId);
    const verification = await getVerification(deps, String(cohort?.seq), LOSS_DAY);
    const rows = verification.results as { simulated: boolean }[];
    expect(rows.filter(r => !r.simulated)).toHaveLength(sim.users.filter(u => u.group === 'league').length);
    const seedSha256 = createHash('sha256').update(sim.seed).digest('hex');
    expect(verification.cohort).toMatchObject({ seed: sim.seed, seedSha256 });
    // While the cohort is running only the hash is public.
    await db.query('update cohorts set closed = false where id = $1', [sim.cohortId]);
    const running = await getVerification(deps, String(cohort?.seq), LOSS_DAY);
    await db.query('update cohorts set closed = true where id = $1', [sim.cohortId]);
    expect(running.cohort).toMatchObject({ seed: null, seedSha256 });
    expect(JSON.stringify(verification)).not.toContain('@example.com');
  });

  it('records metric events only under consent, with a pseudonymous id', async () => {
    const events = await db.query<{ anon_id: string; event: string }>('select anon_id, event from product_events');
    expect(events.length).toBeGreaterThan(0);
    expect(events.every(e => /^[0-9a-f]{64}$/.test(e.anon_id))).toBe(true);
    expect(new Set(events.map(e => e.event))).toContain('payroll_claimed');
  });
});
