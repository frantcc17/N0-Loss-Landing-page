// "Cadena del tope" end to end (params v2): reaching the cap, the nightly close forming the
// chain with new simulated participants, choosing a turn through the API and collecting it.
import {
  CURRENT_PARAMS_VERSION, DemoError, assignGroup, chooseChainTurn, claimPayroll, getOrCreateCohort, getResults, getState, loadParams,
  localMidnight, makeDeposit, startDemo,
} from '@n0loss/api/demo';
import type { Db, DemoDeps } from '@n0loss/api/demo';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const START = '2026-11-16';
const TZ = 'Europe/Madrid';
const HOUR = 3_600_000;
const dayAt = (day: number, hours: number): Date => new Date(localMidnight(START, TZ).getTime() + (day - 1) * 24 * HOUR + hours * HOUR);
const CAP = loadParams(CURRENT_PARAMS_VERSION).caps.perAccountCents;

interface World {
  db: Db;
  deps: DemoDeps;
  users: [number, number];
  setNow: (d: Date) => void;
}

/** Two league users who fill their savings late on day 1 (an extra credit stands in for weeks of payroll), so they arrive last to the cap. */
async function world(): Promise<World> {
  const db = await createTestDatabase();
  const ids = await createAccounts(db, 2);
  const params = loadParams(CURRENT_PARAMS_VERSION);
  let seed = 1;
  while (!ids.every(id => assignGroup(String(seed), id, params) === 'league')) seed += 1;
  let now = dayAt(1, 9);
  const deps: DemoDeps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed) };
  const users: [number, number] = [ids[0] ?? 0, ids[1] ?? 0];
  for (const [i, userId] of users.entries()) {
    now = dayAt(1, 23.5 + 0.2 * i);
    await startDemo(deps, userId, { objectiveCents: 3000, consentMetrics: true });
    await claimPayroll(deps, userId);
    const participant = await db.query<{ id: string }>('select id from participants where user_id = $1', [userId]);
    await db.query("insert into movements (participant_id, day, kind, cents, occurred_at) values ($1, 1, 'bonus', $2, $3)", [participant[0]?.id, CAP, now]);
    await makeDeposit(deps, userId, CAP);
  }
  return { db, deps, users, setNow: d => { now = d; } };
}

describe('chain at the cap, end to end', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
    await runNightlyClose(w.db, dayAt(2, 0.1));
  }, 120_000);

  it('closes day 1 with both users in one chain of 12, completed with new simulated participants', async () => {
    const state = await w.db.query<{ chains: { members: { participantId: string }[] }[]; queue: unknown[] }>('select chains, queue from cohort_chain_state where day = 1');
    const chains = state[0]?.chains ?? [];
    const real = await w.db.query<{ id: string }>('select id from participants where user_id is not null order by user_id');
    const ours = chains.find(c => c.members.some(m => m.participantId === real[0]?.id));
    expect(ours?.members).toHaveLength(12);
    expect(ours?.members.some(m => m.participantId === real[1]?.id)).toBe(true);
    expect(state[0]?.queue).toEqual([]);
    // 100 "A tope" simulated + 2 real = 102 at the cap: 8 full chains, and the 6 left are completed with 6 new ones.
    expect(chains).toHaveLength(9);
    const created = await w.db.query<{ n: number }>('select count(*)::int as n from participants where joined_day = 1 and sim_index >= 998');
    expect(created[0]?.n).toBeGreaterThan(0);
    const rows = await w.db.query<{ in_league: boolean; queued: boolean; chain: { month: number; turn: number | null } | null }>(
      'select in_league, queued, chain from month_results where participant_id = $1 and day = 1', [real[0]?.id],
    );
    expect(rows[0]).toMatchObject({ in_league: true, queued: false, chain: { month: 0, turn: null } });
  });

  it('lets each user choose a turn on the first day; an earlier arrival keeps a clashing choice', async () => {
    const [first, second] = w.users;
    w.setNow(dayAt(2, 10));
    const state = await getState(w.deps, first);
    expect(state.chain).toMatchObject({ status: 'member', months: 12, month: 1, choosing: true, turn: null });
    await expect(chooseChainTurn(w.deps, first, 13)).rejects.toMatchObject({ status: 422, code: 'turn' });
    expect(await chooseChainTurn(w.deps, first, 1)).toMatchObject({ turn: 1 });
    await expect(chooseChainTurn(w.deps, second, 1)).rejects.toBeInstanceOf(DemoError);
    await expect(chooseChainTurn(w.deps, second, 1)).rejects.toMatchObject({ status: 409, code: 'turn_taken' });
    expect(await chooseChainTurn(w.deps, second, 2)).toMatchObject({ turn: 2 });
    const again = await getState(w.deps, second);
    expect(again.chain).toMatchObject({ chosenTurn: 2, takenTurns: [1] });
    await claimPayroll(w.deps, first);
    await claimPayroll(w.deps, second);
    await runNightlyClose(w.db, dayAt(3, 0.1));
  }, 120_000);

  it('pays the pot of month 1 to the first user as a chain claim, with the chainTurn achievement', async () => {
    const [first, second] = w.users;
    w.setNow(dayAt(3, 10));
    const result = await getResults(w.deps, first, 2);
    // Still in the league, under the maintenance rule: it entered and did not withdraw.
    expect(result).toMatchObject({ inLeague: true, maintenance: true, complied: true, chain: { turn: 1, month: 1 } });
    expect((result.points as { improvement: number }).improvement).toBe(0);
    const payout = (result.chain as { payoutCents: number }).payoutCents;
    expect(payout).toBeGreaterThan(0);
    // One claim with everything collected that day: the chain pot and, in maintenance, any league prize.
    const prize = Number(result.prizeCents);
    expect(result.claim).toEqual({ amountCents: payout + prize, claimed: false, source: prize > 0 ? 'both' : 'chain', txHash: null });
    expect(result.achievements).toContain('chainTurn');
    const other = await getResults(w.deps, second, 2);
    expect(other).toMatchObject({ chain: { turn: 2, payoutCents: 0 } });
    // Its only possible claim that day is a league prize won under maintenance.
    const otherPrize = Number(other.prizeCents);
    expect(other.claim).toEqual(otherPrize > 0 ? { amountCents: otherPrize, claimed: false, source: 'league', txHash: null } : null);
    await expect(chooseChainTurn(w.deps, second, 3)).rejects.toMatchObject({ status: 409, code: 'no_turn_choice' });
    const pool = await w.db.query<{ chains_cents: number }>("select chains_cents from pools where group_name = 'league' and day = 2");
    expect(Number(pool[0]?.chains_cents)).toBeGreaterThanOrEqual(payout);
  });

  it('stores the anti-attack variant of each cohort: odd without the fixes, even with them', async () => {
    const odd = await getOrCreateCohort(w.db, START, CURRENT_PARAMS_VERSION);
    const even = await getOrCreateCohort(w.db, '2026-11-17', CURRENT_PARAMS_VERSION);
    expect([odd.seq % 2, odd.antiAttack]).toEqual([1, false]);
    expect([even.seq % 2, even.antiAttack]).toEqual([0, true]);
  });
});
