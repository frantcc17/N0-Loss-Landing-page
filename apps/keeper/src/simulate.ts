// Phase 2 acceptance script (SPEC.md): creates a cohort, simulates all its days with
// real users acting through the demo operations, and runs the nightly close every night.
// Runs on an in-memory Postgres (PGlite). Usage: pnpm --filter @n0loss/keeper simulate

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  CURRENT_PARAMS_VERSION, DemoError, addDays, answerSurvey, applyMigrations, assignGroup, claimPayroll, completeAd, getCohort, getDemoProfile,
  loadParams, localMidnight, makeDeposit, makeWithdrawal, pgliteDb, resolveShock, savingsNow, startAd, startDemo,
} from '@n0loss/api/demo';
import type { Db, DemoDeps, Group } from '@n0loss/api/demo';
import { runNightlyClose } from './close.js';
import type { CohortCloseReport } from './close.js';

const LANDING_SCHEMA = join(import.meta.dirname, '..', '..', 'api', 'schema.sql');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A fresh in-memory database with the landing schema and the demo migrations. */
export async function createTestDatabase(): Promise<Db> {
  const pg = new PGlite();
  await pg.exec(readFileSync(LANDING_SCHEMA, 'utf8'));
  const db = pgliteDb(pg);
  await applyMigrations(db);
  return db;
}

/** Creates confirmed landing accounts (waitlist + account_users) and returns their ids. */
export async function createAccounts(db: Db, count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 1; i <= count; i += 1) {
    const email = `demo-user-${i}@example.com`;
    const w = await db.query<{ id: number }>(
      "insert into waitlist (email, country, deposit_size, confirmed_at) values ($1, 'ES', 'ND', now()) returning id",
      [email],
    );
    const a = await db.query<{ id: number }>(
      "insert into account_users (waitlist_id, email, password_hash, email_confirmed_at) values ($1, $2, 'x', now()) returning id",
      [w[0]?.id, email],
    );
    ids.push(Number(a[0]?.id));
  }
  return ids;
}

export interface SimulationOptions {
  db: Db;
  /** Madrid date of the cohort's first day. */
  startDate: string;
  realUsers?: number;
  /** Called with the day number right before each nightly close. */
  beforeClose?: (day: number, deps: DemoDeps) => Promise<void>;
  afterClose?: (day: number, reports: CohortCloseReport[]) => Promise<void>;
}

export interface SimulationResult {
  cohortId: string;
  seed: string;
  users: { userId: number; group: Group }[];
  closes: CohortCloseReport[][];
}

/** The simulation keeps the experiment (half in the control group) to exercise both paths, although the demo runs without it. */
const CONTROL_SHARE_BPS = 5000;

/** First seed (1, 2, 3...) that puts at least one user in each group, so both paths are exercised. */
export function seedWithBothGroups(userIds: number[]): string {
  const params = loadParams(CURRENT_PARAMS_VERSION);
  for (let s = 1; ; s += 1) {
    const groups = new Set(userIds.map(id => assignGroup(String(s), id, params, CONTROL_SHARE_BPS)));
    if (groups.size === 2) return String(s);
  }
}

/** Deposits `amount`, or only what still fits under the savings cap (nothing if it is full). */
async function depositUpTo(deps: DemoDeps, userId: number, amount: number): Promise<void> {
  try {
    await makeDeposit(deps, userId, amount);
  } catch (err) {
    if (!(err instanceof DemoError) || err.code !== 'cap') throw err;
    const profile = await getDemoProfile(deps.db, userId);
    const cohort = profile ? await getCohort(deps.db, profile.cohortId) : null;
    if (!profile || !cohort) throw err;
    const room = loadParams(cohort.paramsVersion).caps.perAccountCents - (await savingsNow(deps.db, cohort, profile.group, profile.participantId)).valueCents;
    if (room > 0) await makeDeposit(deps, userId, room);
  }
}

export async function simulateCohort(options: SimulationOptions): Promise<SimulationResult> {
  const { db, startDate } = options;
  const params = loadParams(CURRENT_PARAMS_VERSION);
  const tz = params.demo.timezone;
  const userIds = await createAccounts(db, options.realUsers ?? 3);
  const seed = seedWithBothGroups(userIds);
  let now = new Date(localMidnight(startDate, tz).getTime() + 9 * HOUR);
  const deps: DemoDeps = { db, now: () => now, eventSalt: 'simulation-salt', adminEmails: [], newSeed: () => seed, controlShareBps: CONTROL_SHARE_BPS };
  const at = (day: number, minutes: number): Date => new Date(localMidnight(addDays(startDate, day - 1), tz).getTime() + 9 * HOUR + minutes * MINUTE);

  const objectives = [5000, 3000, 4000];
  for (const [i, userId] of userIds.entries()) {
    now = at(1, i);
    await startDemo(deps, userId, { objectiveCents: objectives[i % objectives.length], consentMetrics: true, utmSource: 'simulation' });
  }
  const users = await Promise.all(userIds.map(async userId => ({ userId, group: (await getDemoProfile(db, userId))?.group ?? 'league' })));
  const cohortId = (await getDemoProfile(db, userIds[0] ?? 0))?.cohortId ?? '';
  const closes: CohortCloseReport[][] = [];
  // Event days come from the params (8 and 22 with 30 days; 7 and 18 with the 21 of params v4).
  const expenseDay = params.events.shocks.find(s => s.type === 'expense')?.day ?? 0;
  const lossDay = params.events.shocks.find(s => s.type === 'vault_loss')?.day ?? 0;

  for (let day = 1; day <= params.demo.days; day += 1) {
    for (const [i, { userId, group }] of users.entries()) {
      const behaviour = i % 3;
      // Behaviour 2 does not log in on days 5 and 6.
      if (behaviour === 2 && (day === 5 || day === 6)) continue;
      now = at(day, 10 * i);
      await claimPayroll(deps, userId);
      if (day === expenseDay) {
        now = at(day, 10 * i + 1);
        // The car repair: paid from the account when it is enough, otherwise partly from savings.
        const profile = await getDemoProfile(db, userId);
        const fromSavings = behaviour === 2 ? 2000 : 0;
        if (profile) await resolveShock(deps, userId, fromSavings);
      }
      now = at(day, 10 * i + 2);
      if (behaviour === 0) {
        await depositUpTo(deps, userId, 5000);
      } else if (behaviour === 1) {
        await depositUpTo(deps, userId, day % 2 === 0 ? 6000 : 1000);
        if (day === 10) {
          now = at(day, 10 * i + 3);
          await makeWithdrawal(deps, userId, 2000, 'Prueba de retirada');
        }
      } else {
        await depositUpTo(deps, userId, 4000);
      }
      if (group === 'league' && behaviour !== 1) {
        for (let ad = 0; ad < params.ads.maxPerDay; ad += 1) {
          now = at(day, 10 * i + 4 + ad);
          await startAd(deps, userId, `ad-${ad}`);
          now = new Date(now.getTime() + 16_000);
          await completeAd(deps, userId, `ad-${ad}`);
        }
      }
      if (day === 1 || day === lossDay) {
        const answers = day === 1 ? { monthly_savings: '50-100', saving_purpose: 'colchon' } : { custody: 'n0loss', yield_guaranteed: 'no', can_lose_savings: 'yes' };
        await answerSurvey(deps, userId, day, answers);
      }
    }
    await options.beforeClose?.(day, deps);
    now = new Date(localMidnight(addDays(startDate, day), tz).getTime() + 5 * MINUTE);
    const reports = await runNightlyClose(db, now, { keepControl: true });
    closes.push(reports);
    await options.afterClose?.(day, reports);
  }
  return { cohortId, seed, users, closes };
}

/** CLI entry: prints a summary of a simulated cohort. */
async function main(): Promise<void> {
  const db = await createTestDatabase();
  const result = await simulateCohort({ db, startDate: '2027-02-15' });
  const summary = await db.query(
    `select p.alias, p.group_name, count(r.*)::int as days, sum(r.complied::int)::int as complied_days,
            sum(r.prize_cents)::int as prize_cents, max(r.savings_cents)::float as savings_cents
       from participants p join month_results r on r.participant_id = p.id
      where p.cohort_id = $1 and p.user_id is not null group by p.alias, p.group_name order by p.alias`,
    [result.cohortId],
  );
  const pools = await db.query("select sum(total_cents)::int as total, sum(distributed_cents)::int as distributed from pools where cohort_id = $1 and group_name = 'league'", [result.cohortId]);
  console.log(`Cohort ${result.cohortId} (seed ${result.seed}): ${result.closes.length} nightly closes`);
  console.table(summary);
  console.log('League pool over 30 days (cents):', pools[0]);
}

// Launched directly (tsx) or through scripts/run-bundled.mjs, which sets N0LOSS_RUN_ENTRY. The file
// name is checked, not import.meta.url: inside a bundle every module shares the entry's.
const launched = process.env.N0LOSS_RUN_ENTRY ?? process.argv[1] ?? '';
if (/[\\/]simulate\.ts$/.test(launched)) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
