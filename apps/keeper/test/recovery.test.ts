// The nightly close is idempotent and resumes after a failure without partial writes.
import { startDemo, claimPayroll, makeDeposit, localMidnight, getCohort } from '@n0loss/api/demo';
import type { Db, DemoDeps } from '@n0loss/api/demo';
import { describe, expect, it } from 'vitest';
import { closeCohortDay, isDayOver, runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const START = '2026-11-16';
const morning = localMidnight(START, 'Europe/Madrid').getTime() + 10 * 3_600_000;
const nextNight = new Date(localMidnight('2026-11-17', 'Europe/Madrid').getTime() + 60_000);

async function oneUserCohort(): Promise<{ db: Db; cohortId: string }> {
  const db = await createTestDatabase();
  const [userId] = await createAccounts(db, 1);
  const deps: DemoDeps = { db, now: () => new Date(morning), eventSalt: 's', adminEmails: [], newSeed: () => '3' };
  await startDemo(deps, userId ?? 0, { objectiveCents: 3000, consentMetrics: false });
  await claimPayroll(deps, userId ?? 0);
  await makeDeposit(deps, userId ?? 0, 3000);
  const cohortId = (await db.query<{ id: string }>('select id from cohorts'))[0]?.id ?? '';
  return { db, cohortId };
}

/** Participants of the cohort active on day 1 (simulated late joiners start in month 13). */
async function activeOnDay1(db: Db): Promise<number> {
  const rows = await db.query<{ n: number }>('select count(*)::int as n from participants where joined_day = 1');
  return Number(rows[0]?.n);
}

describe('nightly close recovery', () => {
  it('does not close a day before it is over', async () => {
    const { db, cohortId } = await oneUserCohort();
    const cohort = await getCohort(db, cohortId);
    expect(cohort && isDayOver(cohort, 1, new Date(morning))).toBe(false);
    expect(await runNightlyClose(db, new Date(morning))).toEqual([{ cohortId, closedDays: [] }]);
  }, 60_000);

  it('retakes a run left in "running" by a crash', async () => {
    const { db, cohortId } = await oneUserCohort();
    await db.query("insert into close_runs (cohort_id, day, status) values ($1, 1, 'running')", [cohortId]);
    expect(await runNightlyClose(db, nextNight)).toEqual([{ cohortId, closedDays: [1] }]);
    const results = await db.query<{ n: number }>('select count(*)::int as n from month_results where day = 1');
    expect(results[0]?.n).toBe(await activeOnDay1(db));
  }, 60_000);

  it('marks a failed close as failed, writes nothing, and succeeds on the next pass', async () => {
    const { db, cohortId } = await oneUserCohort();
    let fail = true;
    const flaky: Db = {
      query: (sql, params) => db.query(sql, params),
      transaction: fn => db.transaction(async tx => {
        const result = await fn(tx);
        if (fail) throw new Error('simulated crash before commit');
        return result;
      }),
    };
    const first = await runNightlyClose(flaky, nextNight);
    expect(first[0]?.error).toBe('simulated crash before commit');
    const status = await db.query<{ status: string }>('select status from close_runs where cohort_id = $1 and day = 1', [cohortId]);
    expect(status[0]?.status).toBe('failed');
    expect((await db.query<{ n: number }>('select count(*)::int as n from month_results'))[0]?.n).toBe(0);
    fail = false;
    expect(await runNightlyClose(flaky, nextNight)).toEqual([{ cohortId, closedDays: [1] }]);
    expect((await db.query<{ n: number }>('select count(*)::int as n from month_results'))[0]?.n).toBe(await activeOnDay1(db));
    expect(await closeCohortDay(db, cohortId, 1, nextNight)).toBe('skipped');
  }, 60_000);
});
