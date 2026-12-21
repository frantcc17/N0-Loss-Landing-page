// params v2: equal split of ties, flexible streak, comeback emblems, habit improvement,
// chain re-entry and the floor of the chain pot (SPEC.md, "Protección del hábito" and "Cadena del tope").
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ChainState, QueueEntry } from '../src/chain.js';
import { closeMonth } from '../src/close-month.js';
import type { CloseMonthOutput, DayActivity, MonthResult, ParticipantState } from '../src/close-month.js';
import { ANTI_ATTACK_OFF, paramsForCohort, parseParams } from '../src/params.js';
import type { MonthlyParams as Params } from '../src/params.js';
import { emptyVault } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const v2 = (): Params => parseParams(JSON.parse(readFileSync(`${root}config/params.v2.json`, 'utf8'))) as Params;
const CAP = 100_000;

/** v2 without sponsor, shocks or anti-attack fixes, so each test controls the numbers. */
function quiet(change: (p: Params) => void = () => undefined): Params {
  const p = structuredClone(v2());
  p.sponsor.enabled = false;
  p.events.shocks = [];
  p.antiAttack = { ...ANTI_ATTACK_OFF };
  change(p);
  return p;
}

function real(id: string): ParticipantState {
  return {
    id, simProfile: null, simIndex: null, stellarAccount: null, excludedFromPrizes: false, joinedDay: 1,
    objectiveCents: 3000, shares: 0, streak: 0, netHistoryCents: [], bestAvg3Cents: 0, maxSavingsCents: 0, achievements: [],
  };
}
const act = (depositsCents: number, over: Partial<DayActivity> = {}): DayActivity => ({
  depositsCents, withdrawalsCents: 0, completionHour: depositsCents > 0 ? 1 : null, adsCompleted: 0, payrollCollected: true, ...over,
});

/** Closes the days in a row for real participants only (no simulated fill). */
function run(params: Params, ids: string[], days: number, activity: (day: number) => Record<string, DayActivity>): CloseMonthOutput[] {
  let vault: VaultState = emptyVault();
  let participants = ids.map(real);
  let carryInCents = 0;
  let chains: ChainState[] = [];
  let chainQueue: QueueEntry[] = [];
  const outs: CloseMonthOutput[] = [];
  for (let day = 1; day <= days; day += 1) {
    const out = closeMonth({ params, cohort: { id: 'h', seed: '5', day }, vault, participants, realActivity: activity(day), carryInCents, chains, chainQueue });
    ({ vault, participants, chains, chainQueue } = { vault: out.vault, participants: out.participants, chains: out.chains, chainQueue: out.chainQueue });
    carryInCents = out.pool.carryOutCents;
    outs.push(out);
  }
  return outs;
}
const result = (outs: CloseMonthOutput[], day: number, id: string): MonthResult => {
  const r = outs[day - 1]?.results.find(x => x.participantId === id);
  if (!r) throw new Error(`No result for ${id} on day ${day}`);
  return r;
};
const stateOn = (outs: CloseMonthOutput[], day: number, id: string): ParticipantState | undefined => outs[day - 1]?.participants.find(p => p.id === id);

describe('equal split of ties in every v2 cohort', () => {
  it('pays tied participants the same, whatever the hour they completed, also without the anti-attack fixes', () => {
    const { params: cohortParams, antiAttack } = paramsForCohort(v2(), 1);
    const params = cohortParams as Params;
    expect(antiAttack).toBe(false);
    params.sponsor.enabled = true;
    params.events.shocks = [];
    const ids = Array.from({ length: 10 }, (_, i) => `r${i}`);
    const [out] = run(params, ids, 1, () => Object.fromEntries(ids.map((id, i) => [id, act(6000, { completionHour: i + 1 })])));
    const prizes = new Set(out?.results.map(r => r.prizeCents));
    expect(prizes.size).toBe(1);
    expect(out?.results.every(r => r.winner)).toBe(true);
  });
});

describe('flexible streak', () => {
  // Days 1-2 comply, 3 fails (quarter 0), 4 complies, 5 and 6 fail (quarter 1), 7 complies.
  const pattern = new Map([[1, 3000], [2, 3000], [3, 0], [4, 3000], [5, 0], [6, 0], [7, 3000]]);
  const outs = run(quiet(), ['r1', 'r2'], 7, day => ({ r1: act(pattern.get(day) ?? 0), r2: act(3000) }));
  const streak = (day: number): number | undefined => stateOn(outs, day, 'r1')?.streak;

  it('freezes the streak on the first failed month of a quarter', () => {
    expect([streak(1), streak(2), streak(3), streak(4), streak(5)]).toEqual([1, 2, 2, 3, 3]);
    expect(result(outs, 3, 'r1').complied).toBe(false);
    expect(result(outs, 3, 'r1').ptsStreak).toBeCloseTo((20 * 2) / 12, 9);
  });

  it('breaks it on the second failed month of the same quarter', () => {
    expect(streak(6)).toBe(0);
    expect(streak(7)).toBe(1);
  });

  it('breaks it at once without the grace (v1 behaviour)', () => {
    const plain = run(quiet(p => { p.score.streakGracePerQuarter = 0; }), ['r1', 'r2'], 4, day => ({ r1: act(pattern.get(day) ?? 0), r2: act(3000) }));
    expect(stateOn(plain, 3, 'r1')?.streak).toBe(0);
  });

  it('gives comeback emblems when complying after the streak broke, once per quarter', () => {
    expect(result(outs, 7, 'r1').emblems.comeback).toBe(5);
    expect(outs.flatMap(o => o.results).filter(r => r.participantId === 'r1' && r.emblems.comeback > 0).map(r => r.day)).toEqual([7]);
    // Without the grace, two breaks fit in one quarter (months 4-6): only the first return pays.
    const noGrace = run(quiet(p => { p.score.streakGracePerQuarter = 0; }), ['r1', 'r2'], 6, day => ({
      r1: act(new Map([[1, 3000], [2, 3000], [3, 3000], [4, 0], [5, 3000], [6, 0]]).get(day) ?? 0),
      r2: act(3000),
    }));
    expect(result(noGrace, 5, 'r1').emblems.comeback).toBe(5);
    const again = run(quiet(p => { p.score.streakGracePerQuarter = 0; }), ['r1', 'r2'], 7, day => ({
      r1: act(new Map([[1, 3000], [2, 3000], [3, 3000], [4, 0], [5, 3000], [6, 0], [7, 0]]).get(day) ?? 0),
      r2: act(3000),
    }));
    expect(again.flatMap(o => o.results).filter(r => r.participantId === 'r1').map(r => r.emblems.comeback)).toEqual([0, 0, 0, 0, 5, 0, 0]);
    expect(result(outs, 1, 'r1').emblems.comeback).toBe(0); // the first month is not a comeback
  });
});

describe('habit improvement', () => {
  // r1 complies with 60 on months 1, 4 and 5 and fails 2-3 (60 = twice the objective), then saves only the objective on month 6.
  const back = new Map([[1, 6000], [2, 0], [3, 0], [4, 6000], [5, 6000], [6, 3000]]);
  const params = quiet(p => { p.score.streakGracePerQuarter = 0; });

  it('scores the return to the habit even when the amount does not grow', () => {
    const outs = run(params, ['r1', 'r2'], 6, day => ({ r1: act(back.get(day) ?? 0), r2: act(3000) }));
    const amountOnly = run(quiet(p => { p.score.streakGracePerQuarter = 0; p.score.habitImprovement = false; }), ['r1', 'r2'], 6, day => ({ r1: act(back.get(day) ?? 0), r2: act(3000) }));
    // Amounts: 30 against the mean of 0, 60, 60 = 40 → ratio 0.75. Habit: 3 complied months against 1 → ratio 3.
    expect(result(amountOnly, 6, 'r1').improvementRatio).toBeCloseTo(0.75, 9);
    expect(result(amountOnly, 6, 'r1').ptsImprovement).toBeCloseTo(7.5, 9);
    expect(result(outs, 6, 'r1').improvementRatio).toBe(3);
    expect(result(outs, 6, 'r1').ptsImprovement).toBe(30);
    expect(stateOn(outs, 6, 'r1')?.compliedHistory).toEqual([true, false, false, true, true, true]);
  });

  it('does not reward failing now and then on purpose: one month in four never leaves a bad spell', () => {
    // Months 1-3 and 5-6 complied, month 4 failed: the 3 months before the last two hold 2 complied.
    const periodic = new Map([[1, 3000], [2, 3000], [3, 3000], [4, 0], [5, 3000], [6, 3000]]);
    const outs = run(params, ['r1', 'r2'], 6, day => ({ r1: act(periodic.get(day) ?? 0), r2: act(3000) }));
    const amountOnly = run(quiet(p => { p.score.streakGracePerQuarter = 0; p.score.habitImprovement = false; }), ['r1', 'r2'], 6, day => ({ r1: act(periodic.get(day) ?? 0), r2: act(3000) }));
    expect(result(outs, 6, 'r1').improvementRatio).toBe(result(amountOnly, 6, 'r1').improvementRatio);
  });

  it('does not reward alternating months, nor the first five months', () => {
    const alternating = new Map([[1, 0], [2, 6000], [3, 0], [4, 6000], [5, 0], [6, 3000]]);
    const outs = run(params, ['r1', 'r2'], 6, day => ({ r1: act(alternating.get(day) ?? 0), r2: act(3000) }));
    const amountOnly = run(quiet(p => { p.score.streakGracePerQuarter = 0; p.score.habitImprovement = false; }), ['r1', 'r2'], 6, day => ({ r1: act(alternating.get(day) ?? 0), r2: act(3000) }));
    expect(result(outs, 6, 'r1').improvementRatio).toBe(result(amountOnly, 6, 'r1').improvementRatio);
    // Month 5 has only four months before it: the habit ratio does not apply yet.
    const early = run(params, ['r1', 'r2'], 5, day => ({ r1: act(back.get(day) ?? 0, { completionHour: 2 }), r2: act(3000) }));
    const earlyAmount = run(quiet(p => { p.score.streakGracePerQuarter = 0; p.score.habitImprovement = false; }), ['r1', 'r2'], 5, day => ({ r1: act(back.get(day) ?? 0, { completionHour: 2 }), r2: act(3000) }));
    expect(result(early, 5, 'r1').improvementRatio).toBe(result(earlyAmount, 5, 'r1').improvementRatio);
  });
});

describe('chain re-entry', () => {
  // r1 fills the savings, collects turn 1, leaves with a one-cent withdrawal and tries to come back.
  const activity = (cent: (day: number) => DayActivity | null) => (day: number): Record<string, DayActivity> => ({
    r1: cent(day) ?? (day === 1 ? act(CAP) : day === 2 ? act(0, { chainTurnChoice: 1 }) : day === 3 ? act(0, { withdrawalsCents: 1 }) : act(0)),
    r2: act(3000),
  });
  const queuedOrMember = (out: CloseMonthOutput | undefined): boolean =>
    (out?.chainQueue.some(q => q.participantId === 'r1') ?? false) || (out?.chains.some(c => !c.finished && c.members.some(m => m.participantId === 'r1' && !m.left)) ?? false);

  it('cannot come back while the chain it left is running, even depositing to the cap', () => {
    const outs = run(quiet(), ['r1', 'r2'], 12, activity(day => (day >= 4 ? act(1) : null)));
    expect(result(outs, 2, 'r1').chain).toMatchObject({ turn: 1 });
    expect(result(outs, 3, 'r1').chain).toMatchObject({ left: true });
    for (const day of [4, 8, 12]) expect(queuedOrMember(outs[day - 1])).toBe(false);
    // Back in the league at the cap, it no longer complies just by being there: it has to save its objective.
    expect(result(outs, 5, 'r1')).toMatchObject({ inLeague: true, atCap: true, complied: false });
  });

  it('after that chain ends, comes back only with a deposit that day', () => {
    // The chain formed on day 1 has 12 months and ends on day 13.
    const idle = run(quiet(), ['r1', 'r2'], 15, activity(() => null));
    expect(queuedOrMember(idle[13])).toBe(false);
    expect(queuedOrMember(idle[14])).toBe(false);
    const back = run(quiet(), ['r1', 'r2'], 15, activity(day => (day === 15 ? act(1) : null)));
    expect(queuedOrMember(back[13])).toBe(false);
    expect(queuedOrMember(back[14])).toBe(true);
  });
});

describe('floor of the chain pot', () => {
  const withSponsor = (floor: boolean) => quiet(p => {
    p.sponsor.enabled = true;
    if (!floor && p.chain) delete p.chain.floor;
  });
  // r1 goes to a chain; ten league participants comply, and their ads make the pool per complier large.
  const league = Array.from({ length: 10 }, (_, i) => `l${i}`);
  const play = (params: Params) => run(params, ['r1', ...league], 2, day => ({
    r1: day === 1 ? act(CAP) : act(0, { chainTurnChoice: 1 }),
    ...Object.fromEntries(league.map(id => [id, act(3000, { adsCompleted: 300 })])),
  }));

  it('tops the pot up to the league average per complier times the members, from the sponsor\'s treasury share', () => {
    const [withFloor, without] = [play(withSponsor(true)), play(withSponsor(false))];
    const p = withSponsor(true);
    const reserve = p.sponsor.monthlyCents - Math.floor((p.sponsor.monthlyCents * p.sponsor.poolShareBps) / 10_000);
    const payout = withFloor[1]?.chainPayouts[0];
    const pool = withFloor[1]?.pool;
    const floor = Math.floor(((pool?.distributedCents ?? 0) / 10) * 12);
    expect(payout?.topUpCents).toBe(Math.min(Math.max(0, floor - (payout?.potCents ?? 0)), reserve));
    expect(payout?.topUpCents).toBeGreaterThan(0);
    expect(payout?.paidCents).toBe((payout?.potCents ?? 0) + (payout?.topUpCents ?? 0));
    expect(without[1]?.chainPayouts[0]).toMatchObject({ topUpCents: 0, paidCents: without[1]?.chainPayouts[0]?.potCents });
    // It comes out of the treasury, never out of the league pool.
    expect((without[1]?.treasuryCents ?? 0) - (withFloor[1]?.treasuryCents ?? 0)).toBe(payout?.topUpCents);
    expect(withFloor[1]?.pool.totalCents).toBe(without[1]?.pool.totalCents);
  });
});
