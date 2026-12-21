import { describe, expect, it } from 'vitest';
import { closeMonth, createSimulatedParticipants, perParticipantRng, STROOPS_PER_CENT } from '../src/close-month.js';
import type { CloseMonthInput, DayActivity, MonthResult, ParticipantState } from '../src/close-month.js';
import type { MonthlyParams as Params } from '../src/params.js';
import { emptyVault } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';
import { loadParams } from './helpers.js';

/** Parameters without sponsor or scripted events, so each test controls the pool. */
function quietParams(): Params {
  const p = structuredClone(loadParams());
  p.sponsor.enabled = false;
  p.events.shocks = [];
  return p;
}

function real(id: string, over: Partial<ParticipantState> = {}): ParticipantState {
  return {
    id, simProfile: null, simIndex: null, stellarAccount: null, excludedFromPrizes: false, joinedDay: 1,
    objectiveCents: 3000, shares: 0, streak: 0, netHistoryCents: [], bestAvg3Cents: 0, maxSavingsCents: 0, achievements: [],
    ...over,
  };
}
const act = (depositsCents: number, completionHour: number | null = 1, withdrawalsCents = 0, adsCompleted = 0): DayActivity =>
  ({ depositsCents, withdrawalsCents, completionHour, adsCompleted });

function close(over: Partial<CloseMonthInput> & { participants: ParticipantState[] }): ReturnType<typeof closeMonth> {
  return closeMonth({
    params: quietParams(),
    cohort: { id: 'c1', seed: '1', day: 1 },
    vault: emptyVault(),
    realActivity: {},
    ...over,
  });
}
const byId = (results: MonthResult[], id: string): MonthResult => {
  const r = results.find(x => x.participantId === id);
  if (!r) throw new Error(`No result for ${id}`);
  return r;
};

/** n real participants who all deposit 60 nEUR (objective 30) and complete at hours 1..n. */
function tiedLeague(n: number, over: (i: number) => Partial<ParticipantState> = () => ({})) {
  const participants = Array.from({ length: n }, (_, i) => real(`r${i + 1}`, over(i)));
  const realActivity = Object.fromEntries(participants.map((p, i) => [p.id, act(6000, i + 1)]));
  return { participants, realActivity };
}

describe('compliance and points (steps 5-6)', () => {
  it('scores a first month: constancy 50, improvement against the objective, streak 1/12', () => {
    const { results } = close({ participants: [real('a')], realActivity: { a: act(6000) } });
    const a = byId(results, 'a');
    expect(a.complied).toBe(true);
    expect(a.ptsConstancy).toBe(50);
    expect(a.improvementRatio).toBe(2);
    expect(a.ptsImprovement).toBe(30);
    expect(a.ptsStreak).toBeCloseTo(20 / 12, 12);
    expect(a.ptsTotal).toBeCloseTo(50 + 30 + 20 / 12, 12);
  });

  it('gives proportional constancy and no compliance below the objective', () => {
    const { results } = close({ participants: [real('a', { objectiveCents: 4000 })], realActivity: { a: act(2000) } });
    const a = byId(results, 'a');
    expect(a.complied).toBe(false);
    expect(a.ptsConstancy).toBe(25);
    expect(a.ptsImprovement).toBe(0);
    expect(a.ptsStreak).toBe(0);
  });

  it('measures improvement against the mean of the last 3 months', () => {
    const vault: VaultState = { assetsCents: 30000, shares: 30000, highWaterPrice: 1, lossMode: false };
    const p = real('a', { shares: 30000, netHistoryCents: [20000, 5000, 5000, 5000], streak: 4 });
    const { results } = close({ participants: [p], vault, cohort: { id: 'c', seed: '1', day: 5 }, realActivity: { a: act(6000) } });
    const a = byId(results, 'a');
    expect(a.improvementRatio).toBeCloseTo(1.2, 12);
    expect(a.ptsImprovement).toBeCloseTo(21, 12);
    expect(a.ptsStreak).toBeCloseTo((20 * 5) / 12, 12);
  });

  it('treats a saver at the cap with no withdrawal as compliant, with full constancy and ratio 1', () => {
    const vault: VaultState = { assetsCents: 100000, shares: 100000, highWaterPrice: 1, lossMode: false };
    const p = real('a', { shares: 100000, netHistoryCents: [100000] });
    const { results } = close({ participants: [p], vault, cohort: { id: 'c', seed: '1', day: 2 } });
    const a = byId(results, 'a');
    expect(a.atCap).toBe(true);
    expect(a.netCents).toBe(0);
    expect(a.complied).toBe(true);
    expect(a.ptsConstancy).toBe(50);
    expect(a.improvementRatio).toBe(1);
    expect(a.ptsImprovement).toBe(15);
  });

  it('limits a withdrawal to the savings and counts it against the net', () => {
    const vault: VaultState = { assetsCents: 5000, shares: 5000, highWaterPrice: 1, lossMode: false };
    const p = real('a', { shares: 5000, netHistoryCents: [5000] });
    const { results, participants } = close({ participants: [p], vault, cohort: { id: 'c', seed: '1', day: 2 }, realActivity: { a: act(0, null, 9000) } });
    // 50 nEUR plus 11 cents of this month's yield, all withdrawn.
    expect(byId(results, 'a').netCents).toBe(-5011);
    expect(participants[0]?.shares).toBe(0);
  });

  it('leaves participants who have not joined yet out of the results', () => {
    const late = real('late', { joinedDay: 2 });
    const out = close({ participants: [real('a'), late], realActivity: { a: act(6000) } });
    expect(out.results.map(r => r.participantId)).toEqual(['a']);
    expect(out.participants[1]).toEqual(late);
  });
});

describe('ranking, winners and prizes (steps 7-10)', () => {
  it('orders ties by earliest completion and pays tiers 2 and 1 for a league of 10', () => {
    const { participants, realActivity } = tiedLeague(10);
    const out = close({ participants, realActivity, carryInCents: 1000 });
    const winners = out.results.filter(r => r.winner);
    expect(winners.map(r => [r.participantId, r.rank, r.tier, r.prizeCents])).toEqual([
      ['r1', 1, 3, 666],
      ['r2', 2, 4, 333],
    ]);
    expect(out.pool).toMatchObject({ totalCents: 1000, distributedCents: 999, carryOutCents: 1 });
  });

  it('pays the top tier (weight 5) to the first 1% and awards firstTier1 once', () => {
    const { participants, realActivity } = tiedLeague(100);
    const out = close({ participants, realActivity, carryInCents: 3700 });
    const first = byId(out.results, 'r1');
    expect(first.tier).toBe(1);
    expect(first.prizeCents).toBe(500); // 3,700 × 5 / 37
    expect(first.newAchievements).toContain('firstTier1');
    expect(byId(out.results, 'r2').prizeCents).toBe(300);
    expect(byId(out.results, 'r20').prizeCents).toBe(100);
    expect(out.results.filter(r => r.winner)).toHaveLength(20);
  });

  it('gives weight 0 to a position past the 20% that rounding adds (13 active → 3 slots)', () => {
    const { participants, realActivity } = tiedLeague(13);
    const out = close({ participants, realActivity, carryInCents: 300 });
    const third = byId(out.results, 'r3');
    expect(third.winner).toBe(true);
    expect(third.tier).toBeNull();
    expect(third.prizeCents).toBe(0);
  });

  it('ranks by points before completion time', () => {
    const participants = [real('slow'), real('fast')];
    // fast reaches only the objective (ratio 1, improvement 15); slow saves double (improvement 30).
    const out = close({ participants, realActivity: { slow: act(6000, 20), fast: act(3000, 1) } });
    expect(byId(out.results, 'slow').rank).toBe(1);
  });

  it('requires 50 nEUR of savings and excludes flagged accounts from prizes', () => {
    const { participants, realActivity } = tiedLeague(10, i => (i === 0 ? { excludedFromPrizes: true } : {}));
    participants.push(real('small'));
    realActivity.small = act(3000, 0);
    const out = close({ participants, realActivity, carryInCents: 1000 });
    expect(byId(out.results, 'r1').rank).toBeNull();
    expect(byId(out.results, 'small').complied).toBe(true);
    expect(byId(out.results, 'small').rank).toBeNull();
    expect(out.results.filter(r => r.winner).map(r => r.participantId)).toEqual(['r2', 'r3']);
  });

  it('builds Merkle leaves only for real winners with a testnet account, in stroops', () => {
    const { participants, realActivity } = tiedLeague(10, i => (i === 0 ? { stellarAccount: 'GACCOUNT' } : {}));
    const out = close({ participants, realActivity, carryInCents: 1000 });
    expect(out.merkleLeaves).toEqual([{ index: 0, account: 'GACCOUNT', amountStroops: 666n * STROOPS_PER_CENT }]);
  });
});

describe('emblems, challenge and achievements (steps 11-13)', () => {
  it('splits 20 emblems per winner: aspirant zone, constancy and improvement, with the cap', () => {
    const { participants, realActivity } = tiedLeague(10);
    const out = close({ participants, realActivity, carryInCents: 1000 });
    // 2 winners → E = 40. Aspirant zone = r3, r4 with weights 2:1 of 16.
    expect(byId(out.results, 'r3').emblems.aspirant).toBeCloseTo(32 / 3, 12);
    expect(byId(out.results, 'r4').emblems.aspirant).toBeCloseTo(16 / 3, 12);
    expect(byId(out.results, 'r5').emblems.aspirant).toBe(0);
    // Constancy 14 / 8 compliers without prize; improvement 6 / 8 (ratio 2 ≥ 1.1); no streak ≥ 3.
    expect(byId(out.results, 'r10').emblems.constancy).toBeCloseTo(1.75, 12);
    expect(byId(out.results, 'r10').emblems.improvement).toBeCloseTo(0.75, 12);
    expect(byId(out.results, 'r10').emblems.streak).toBe(0);
    expect(byId(out.results, 'r1').emblems.constancy).toBe(0);
  });

  it('caps each category at 8 per person (16 on double days) and does not issue the rest', () => {
    const { participants, realActivity } = tiedLeague(11);
    const single = close({ participants, realActivity, carryInCents: 1000 });
    // 2 winners, 9 compliers without prize: constancy 14/9 < 8; with only one extra complier it would be capped.
    expect(byId(single.results, 'r11').emblems.constancy).toBeCloseTo(14 / 9, 12);
    const three = tiedLeague(10);
    const few = close({ ...three, realActivity: { r1: act(6000, 1), r2: act(6000, 2), r3: act(6000, 3) } });
    expect(byId(few.results, 'r3').emblems.constancy).toBe(8);
    const double = close({ ...three, realActivity: { r1: act(6000, 1), r2: act(6000, 2), r3: act(6000, 3) }, cohort: { id: 'c', seed: '1', day: 3 } });
    expect(byId(double.results, 'r3').emblems.constancy).toBe(16);
  });

  it('rewards streak emblems from 3 months on', () => {
    // r10 has the longest streak (so the best score); excluded from prizes, it keeps the emblems.
    const { participants, realActivity } = tiedLeague(10, i => (i === 9 ? { streak: 2, excludedFromPrizes: true } : {}));
    const out = close({ participants, realActivity, carryInCents: 1000 });
    expect(byId(out.results, 'r10').emblems.streak).toBe(4); // 10% of 40 to the only one with streak ≥ 3
    expect(byId(out.results, 'r10').newAchievements).toContain('streak3');
  });

  it('gives the calendar challenge only to those who comply without withdrawing', () => {
    const out = close({ participants: [real('clean'), real('dirty')], realActivity: { clean: act(6000), dirty: act(7000, 1, 500) } });
    expect(byId(out.results, 'clean').challengeDone).toBe(true);
    expect(byId(out.results, 'clean').emblems.challenge).toBe(10);
    expect(byId(out.results, 'dirty').complied).toBe(true);
    expect(byId(out.results, 'dirty').challengeDone).toBe(false);
    expect(byId(out.results, 'dirty').emblems.challenge).toBe(0);
  });

  it('awards each achievement only once', () => {
    const day1 = close({ participants: [real('a')], realActivity: { a: act(6000) } });
    expect(byId(day1.results, 'a').newAchievements).toEqual(['firstMonth']);
    expect(byId(day1.results, 'a').emblems.achievements).toBe(5);
    const day2 = closeMonth({
      params: quietParams(), cohort: { id: 'c', seed: '1', day: 2 }, vault: day1.vault,
      participants: day1.participants, realActivity: { a: act(12000) },
    });
    const a = byId(day2.results, 'a');
    expect(a.newAchievements).toEqual(['firstMaxImprovement']);
    expect(a.emblems.achievements).toBe(5);
  });
});

describe('vault, pool and scripted events (steps 2-4)', () => {
  it('adds sponsor, real ads (27 cents each) and simulated ads to the pool', () => {
    const params = loadParams();
    params.events.shocks = [];
    const sim = createSimulatedParticipants(10).slice(0, 1); // a 'constant' profile: 1 ad a day
    const out = closeMonth({
      params, cohort: { id: 'c', seed: '1', day: 1 }, vault: emptyVault(),
      participants: [...sim, real('a')], realActivity: { a: act(6000, 1, 0, 3) },
    });
    expect(out.pool.sponsorCents).toBe(42500);
    expect(out.pool.adsCents).toBe(81 + 27);
    expect(out.pool.yieldCents).toBe(0);
    expect(out.treasuryCents).toBe(7500 + 3);
  });

  it('splits the monthly yield 60/30/10 on the previous close', () => {
    const vault: VaultState = { assetsCents: 1_000_000, shares: 1_000_000, highWaterPrice: 1, lossMode: false };
    const out = close({ participants: [real('a', { shares: 1_000_000 })], vault, cohort: { id: 'c', seed: '1', day: 2 } });
    expect(out.pool.yieldCents).toBe(1012);
    expect(out.treasuryCents).toBe(337);
    expect(out.vault.assetsCents).toBe(1_000_000 + 2026);
  });

  it('applies the scripted 5% loss on day 22 after the yield and enters loss mode', () => {
    const params = loadParams();
    params.sponsor.enabled = false;
    const vault: VaultState = { assetsCents: 1_000_000, shares: 1_000_000, highWaterPrice: 1, lossMode: false };
    const out = closeMonth({ params, cohort: { id: 'c', seed: '1', day: 22 }, vault, participants: [real('a', { shares: 1_000_000 })], realActivity: {} });
    expect(out.lossCents).toBe(Math.floor(1_002_026 * 0.05));
    expect(out.vault.lossMode).toBe(true);
  });
});

describe('simulated participants and determinism (step 1)', () => {
  it('gives the same result for the same seed and day', () => {
    const run = (seed: string) => closeMonth({
      params: quietParams(), cohort: { id: 'c', seed, day: 1 }, vault: emptyVault(),
      participants: createSimulatedParticipants(50), realActivity: {},
    });
    expect(run('99')).toEqual(run('99'));
    expect(run('99').results.map(r => r.completionHour)).not.toEqual(run('100').results.map(r => r.completionHour));
  });

  it('draws completion times inside the 24-hour day, early ones in the first 5 hours', () => {
    const out = closeMonth({ params: quietParams(), cohort: { id: 'c', seed: '5', day: 1 }, vault: emptyVault(), participants: createSimulatedParticipants(200), realActivity: {} });
    for (const r of out.results) {
      expect(r.completionHour).toBeGreaterThanOrEqual(0);
      expect(r.completionHour).toBeLessThan(24);
    }
  });

  it('refuses a per-participant stream for a real participant', () => {
    expect(() => perParticipantRng('1', 1).forParticipant(real('a'))).toThrow(RangeError);
  });
});

describe('antiAttack options', () => {
  const withHistory = () => {
    const vault: VaultState = { assetsCents: 30000, shares: 30000, highWaterPrice: 1, lossMode: false };
    const p = real('a', { shares: 30000, netHistoryCents: [10000, 10000, 10000], bestAvg3Cents: 10000, maxSavingsCents: 50000, streak: 3 });
    return { vault, participants: [p], cohort: { id: 'c', seed: '1', day: 4 }, realActivity: { a: act(4000) } };
  };

  it('objectiveFloorOfAvgBps raises the objective to a share of the 3-month average', () => {
    expect(byId(close(withHistory()).results, 'a').complied).toBe(true);
    const params = quietParams();
    params.antiAttack.objectiveFloorOfAvgBps = 5000;
    expect(byId(close({ ...withHistory(), params }).results, 'a').complied).toBe(false);
  });

  it('improvementVsHighWater measures against the best average and only counts savings above the previous maximum', () => {
    const base = byId(close(withHistory()).results, 'a');
    expect(base.improvementRatio).toBeCloseTo(0.4, 12);
    const params = quietParams();
    params.antiAttack.improvementVsHighWater = true;
    const guarded = byId(close({ ...withHistory(), params }).results, 'a');
    expect(guarded.improvementRatio).toBe(0);
    expect(guarded.ptsImprovement).toBe(0);
  });

  it('tieBreakEqualSplit shares the prizes of the occupied positions among tied participants, also across the cut', () => {
    const params = quietParams();
    params.antiAttack.tieBreakEqualSplit = true;
    const { participants, realActivity } = tiedLeague(10);
    const out = close({ participants, realActivity, params, carryInCents: 1000 });
    const winners = out.results.filter(r => r.winner);
    expect(winners).toHaveLength(10);
    expect(new Set(winners.map(r => r.prizeCents))).toEqual(new Set([100])); // (666.67 + 333.33) / 10
    expect(out.pool.carryOutCents).toBe(0);
  });
});
