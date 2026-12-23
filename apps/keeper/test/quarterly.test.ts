// Quarterly model (params v3) end to end on an in-memory testnet: three nights make a quarter.
// The first two closes only build the pool; the third decides aspirants and prizes, publishes
// the Merkle root of the real winners and lets them claim, as in v1.
import { randomBytes } from 'node:crypto';
import {
  CURRENT_PARAMS_VERSION, assignGroup, claimPayroll, claimPrize, getDemoProfile, getLeague, getResults, getState, loadParams, localMidnight,
  makeDeposit, processChainJobs, startDemo,
} from '@n0loss/api/demo';
import type { ChainDeps, Db, DemoDeps } from '@n0loss/api/demo';
import { leafHash, verifyProof } from '@n0loss/merkle';
import { FakeGateway, centsToUnits } from '@n0loss/stellar-client';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const START = '2027-02-15';
const TZ = 'Europe/Madrid';
const HOUR = 3_600_000;
const at = (day: number, hours: number): Date => new Date(localMidnight(START, TZ).getTime() + (day - 1) * 24 * HOUR + hours * HOUR);

let db: Db;
let gateway: FakeGateway;
let chain: ChainDeps;
let deps: DemoDeps;
let userId: number;
let now = at(1, 10);
const run = () => processChainJobs(db, chain, { now: () => now });

/** One day of the challenge: payroll and the objective saved, then the night's close and the queue. */
async function liveDay(day: number): Promise<void> {
  now = at(day, 10);
  await claimPayroll(deps, userId);
  await makeDeposit(deps, userId, 5000);
  await run();
  now = at(day + 1, 0.1);
  await runNightlyClose(db, now, { chain: true });
  await run();
}

beforeAll(async () => {
  db = await createTestDatabase();
  [userId = 0] = await createAccounts(db, 1);
  const params = loadParams(CURRENT_PARAMS_VERSION);
  let seed = 1;
  while (assignGroup(String(seed), userId, params) !== 'league') seed += 1;
  gateway = new FakeGateway({ now: () => Math.floor(now.getTime() / 1000) });
  chain = { gateway, encryptionKey: randomBytes(32) };
  // v3 cohorts finish with v3 after v4 became current: this file keeps checking the v3 stars.
  deps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed), chain, paramsVersion: 'v3' };
  await startDemo(deps, userId, { objectiveCents: 3000, consentMetrics: false });
  await run();
  now = new Date(now.getTime() + 3 * 60_000);
  await run();
}, 120_000);

describe('quarterly model on testnet', () => {
  it('still runs a cohort with params v3 once v4 is current', async () => {
    expect(CURRENT_PARAMS_VERSION).toBe('v4');
    expect((await db.query<{ params_version: string }>('select params_version from cohorts'))[0]?.params_version).toBe('v3');
  });

  it('builds the pool on the first two closes without paying or publishing anything', async () => {
    await liveDay(1);
    await liveDay(2);
    const pools = await db.query<{ day: number; distributed_cents: number; carry_out_cents: number; total_cents: number; merkle_root: string | null; quarter: { close: boolean } }>(
      "select day, distributed_cents, carry_out_cents, total_cents, merkle_root, quarter from pools where group_name = 'league' order by day",
    );
    expect(pools.map(p => [p.day, Number(p.distributed_cents), p.merkle_root, p.quarter.close])).toEqual([[1, 0, null, false], [2, 0, null, false]]);
    expect(Number(pools[1]?.carry_out_cents)).toBe(Number(pools[1]?.total_cents));
    const day1 = await getResults(deps, userId, 1);
    expect(day1).toMatchObject({ complied: true, prizeCents: 0, quarter: { quarter: 1, month: 1, close: false, compliedMonths: 1 }, stars: { puntoPartida: 5, fundador: 10 } });
    expect((await db.query('select 1 from claims')).length).toBe(0);
  });

  it('shows the quarter as it stands: on track, the rung at the close and the projected slots', async () => {
    now = at(3, 10);
    await claimPayroll(deps, userId);
    // Before saving today, today is pending, not failed: still on track, with the streak already
    // earned (2), and the aspirant decision waits for the close.
    const morning = await getLeague(deps, userId);
    expect(morning).toMatchObject({ you: { todayPending: true, onTrack: true, streak: 2, rungAtClose: 1, aspirant: null, winner: null } });
    await makeDeposit(deps, userId, 5000);
    const league = await getLeague(deps, userId);
    expect(league).toMatchObject({ model: 'quarterly', quarter: 1, monthInQuarter: 3, closeDay: 3, you: { todayPending: false, onTrack: true, rungAtClose: 1, compliedMonths: 3 } });
    const state = await getState(deps, userId);
    expect(state).toMatchObject({ stars: { puntoPartida: 5, fundador: 10 }, provisional: { complied: true, quarter: { close: true, aspirant: true } } });
  });

  it('pays the quarter at its third close, with the root of the real winners on testnet and a claim that settles', async () => {
    // First in the order of its rung: the participant has waited longest for a prize.
    await db.query(`update participants set quarter_state = jsonb_set(quarter_state, '{quartersWithoutPrize}', '9') where user_id = $1`, [userId]);
    await run();
    now = at(4, 0.1);
    await runNightlyClose(db, now, { chain: true });
    await run();
    const pool = (await db.query<{ distributed_cents: number; merkle_root: string | null; publish_tx: string | null; quarter: { close: boolean; winners: number; aspirants: number } }>(
      "select distributed_cents, merkle_root, publish_tx, quarter from pools where group_name = 'league' and day = 3",
    ))[0];
    expect(pool?.quarter).toMatchObject({ close: true });
    expect(pool?.quarter.winners).toBeGreaterThan(0);
    expect(Number(pool?.distributed_cents)).toBeGreaterThan(0);
    expect(pool?.publish_tx).not.toBeNull();
    const result = await getResults(deps, userId, 3);
    expect(result).toMatchObject({ complied: true, quarter: { close: true, aspirant: true, rung: 1, quartersWithoutPrize: 9 }, stars: { constelacion: 5, orbita: 0 } });
    expect(Number(result.prizeCents)).toBeGreaterThan(0);
    const claim = (await db.query<{ amount_cents: number; leaf_index: number; proof: string[]; on_chain: boolean }>('select amount_cents, leaf_index, proof, on_chain from claims where day = 3'))[0];
    expect(claim?.on_chain).toBe(true);
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    const leaf = leafHash({ index: claim?.leaf_index ?? 0, account, amount: centsToUnits(claim?.amount_cents ?? 0) });
    expect(verifyProof((claim?.proof ?? []).map(p => Buffer.from(p, 'hex')), Buffer.from(pool?.merkle_root ?? '', 'hex'), leaf)).toBe(true);
    now = at(4, 10);
    const before = gateway.balanceOf(account);
    expect(await claimPrize(deps, userId, 3)).toMatchObject({ day: 3, amountCents: claim?.amount_cents, claimed: true });
    await run();
    expect(gateway.balanceOf(account) - before).toBe(centsToUnits(claim?.amount_cents ?? 0));
  });

  it('starts the next quarter from zero for the turn of whoever collected', async () => {
    const state = (await db.query<{ quarter_state: { quartersWithoutPrize: number; compliedMonths: number; prizesWon: number } }>('select quarter_state from participants where user_id = $1', [userId]))[0];
    expect(state?.quarter_state).toMatchObject({ quartersWithoutPrize: 0, compliedMonths: 0, prizesWon: 1 });
  });
});
