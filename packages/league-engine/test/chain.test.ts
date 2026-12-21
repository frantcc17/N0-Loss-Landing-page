// "Cadena del tope" (SPEC.md, params v2).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assignTurns, chainMonthsAt, proportionalShares } from '../src/chain.js';
import type { ChainState, QueueEntry } from '../src/chain.js';
import { closeMonth, createSimulatedParticipants, STROOPS_PER_CENT } from '../src/close-month.js';
import type { CloseMonthOutput, DayActivity, MonthResult, ParticipantState } from '../src/close-month.js';
import { paramsForCohort, parseParams } from '../src/params.js';
import type { MonthlyParams as Params } from '../src/params.js';
import { Pcg64 } from '../src/rng.js';
import { emptyVault } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const v2Text = readFileSync(`${root}config/params.v2.json`, 'utf8');
const loadV2 = (): Params => parseParams(JSON.parse(v2Text)) as Params;
const CAP = 100_000;

function quietV2(): Params {
  const p = structuredClone(loadV2());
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

const entered = (over: Partial<DayActivity> = {}): DayActivity => ({ depositsCents: 0, withdrawalsCents: 0, completionHour: null, adsCompleted: 0, payrollCollected: true, ...over });

interface Run {
  outs: CloseMonthOutput[];
}

/** Closes `days` days in a row, carrying vault, participants, pool remainder, chains and queue. */
function run(params: Params, participants: ParticipantState[], days: number, activity: (day: number) => Record<string, DayActivity> = () => ({}), seed = '7', firstDay = 1): Run {
  let vault: VaultState = emptyVault();
  let carryInCents = 0;
  let chains: ChainState[] = [];
  let chainQueue: QueueEntry[] = [];
  let state = participants;
  const outs: CloseMonthOutput[] = [];
  for (let day = firstDay; day < firstDay + days; day += 1) {
    const out = closeMonth({ params, cohort: { id: 'k', seed, day }, vault, participants: state, realActivity: activity(day), carryInCents, chains, chainQueue });
    vault = out.vault;
    state = out.participants;
    carryInCents = out.pool.carryOutCents;
    chains = out.chains;
    chainQueue = out.chainQueue;
    outs.push(out);
  }
  return { outs };
}

const result = (out: CloseMonthOutput, id: string): MonthResult => {
  const r = out.results.find(x => x.participantId === id);
  if (!r) throw new Error(`No result for ${id}`);
  return r;
};
const at = (r: Run, day: number): CloseMonthOutput => {
  const out = r.outs[day - 1];
  if (!out) throw new Error(`No close for day ${day}`);
  return out;
};

describe('params v2', () => {
  it('is v1 merged with the block of SPEC.md, field by field', () => {
    type Json = Record<string, unknown>;
    const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
    const merge = (base: Json, over: Json): Json => {
      const out: Json = { ...base };
      for (const [k, v] of Object.entries(over)) out[k] = isObject(v) && isObject(base[k]) ? merge(base[k], v) : v;
      return out;
    };
    const v1 = JSON.parse(readFileSync(`${root}config/params.v1.json`, 'utf8')) as Json;
    const spec = readFileSync(`${root}SPEC.md`, 'utf8');
    const block = /\*\*params v2\*\*[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(spec);
    const fromSpec = JSON.parse(block?.[1] ?? '{}') as Json;
    expect(JSON.parse(v2Text)).toEqual(merge({ ...v1, version: 'v2' }, fromSpec));
  });

  it('applies the anti-attack fixes to even cohorts only', () => {
    const p = loadV2();
    expect(paramsForCohort(p, 2)).toMatchObject({ antiAttack: true, params: { antiAttack: { tieBreakEqualSplit: false, objectiveFloorOfAvgBps: 5000, improvementVsHighWater: true }, prizes: { tieBreak: 'equal_split' } } });
    // Only the experiment's fix (the objective floor) is off in odd cohorts; the improvement against the maximum stays.
    expect(paramsForCohort(p, 3)).toMatchObject({ antiAttack: false, params: { antiAttack: { tieBreakEqualSplit: false, objectiveFloorOfAvgBps: 0, improvementVsHighWater: true }, prizes: { tieBreak: 'equal_split' } } });
    const all = structuredClone(p);
    delete all.antiAttack.experiment;
    expect((paramsForCohort(all, 3).params as Params).antiAttack).toMatchObject({ tieBreakEqualSplit: false, objectiveFloorOfAvgBps: 0, improvementVsHighWater: false });
    const v1 = structuredClone(p);
    delete v1.antiAttack.assignment;
    v1.antiAttack.tieBreakEqualSplit = false;
    v1.antiAttack.objectiveFloorOfAvgBps = 0;
    v1.antiAttack.improvementVsHighWater = false;
    expect(paramsForCohort(v1, 2)).toEqual({ params: v1, antiAttack: false });
  });

  it('rejects inconsistent chain settings', () => {
    const bad = (change: (p: Params) => void): (() => Params) => () => {
      const p = structuredClone(loadV2());
      change(p);
      return parseParams(p) as Params;
    };
    expect(bad(p => { if (p.chain) p.chain.minMonths = 1; })).toThrow(RangeError);
    expect(bad(p => { if (p.chain) p.chain.months = 10; })).toThrow(RangeError);
    expect(bad(p => { if (p.chain) { p.chain.size = 2; p.chain.months = 2; p.chain.minMonths = 3; } })).toThrow(RangeError);
  });
});

describe('chain helpers', () => {
  const chain = (ids: string[]): ChainState => ({
    id: 'c', formedDay: 1, months: ids.length, carryCents: 0, finished: false,
    members: ids.map((participantId, order) => ({ participantId, day: 1, hour: order, order, turn: null, left: false, paid: false })),
  });

  it('keeps valid choices in arrival order, gives the latest free turn to the rest and draws the sims', () => {
    const c = chain(['r1', 'r2', 'r3', 'r4', 's1', 's2']);
    const isReal = (id: string): boolean => id.startsWith('r');
    assignTurns(c, isReal, { r1: 2, r2: 2, r4: 99 }, new Pcg64(1n));
    const turn = (id: string): number | null => c.members.find(m => m.participantId === id)?.turn ?? null;
    expect(turn('r1')).toBe(2);
    expect(turn('r2')).toBe(6); // lost the clash: latest free
    expect(turn('r3')).toBe(5);
    expect(turn('r4')).toBe(4); // invalid choice
    expect([turn('s1'), turn('s2')].sort()).toEqual([1, 3]);
  });

  it('is deterministic for the same stream', () => {
    const a = chain(Array.from({ length: 12 }, (_, i) => `s${i}`));
    const b = chain(Array.from({ length: 12 }, (_, i) => `s${i}`));
    assignTurns(a, () => false, {}, new Pcg64(5n));
    assignTurns(b, () => false, {}, new Pcg64(5n));
    expect(a.members.map(m => m.turn)).toEqual(b.members.map(m => m.turn));
    expect(a.members.map(m => m.turn).sort((x, y) => (x ?? 0) - (y ?? 0))).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it('cuts chains to the days left and stops below the minimum', () => {
    const p = loadV2();
    expect(chainMonthsAt(p as Parameters<typeof chainMonthsAt>[0], 1)).toBe(12);
    expect(chainMonthsAt(p as Parameters<typeof chainMonthsAt>[0], 25)).toBe(5);
    expect(chainMonthsAt(p as Parameters<typeof chainMonthsAt>[0], 28)).toBe(2);
    expect(chainMonthsAt(p as Parameters<typeof chainMonthsAt>[0], 29)).toBeNull();
    expect(proportionalShares(100, [1, 1, 1], 3)).toEqual([33, 33, 33]);
    expect(proportionalShares(0, [1], 1)).toEqual([0]);
  });
});

describe('a v2 season of simulated participants', () => {
  const params = loadV2();
  const season = run(params, createSimulatedParticipants(1000), 30);

  it('puts the "A tope" profile into chains of 12 from day 1, still in the league under the maintenance rule', () => {
    const day1 = at(season, 1);
    expect(day1.chains).toHaveLength(8);
    expect(day1.chainQueue).toHaveLength(4);
    expect(day1.chains.every(c => c.members.length === 12 && c.months === 12)).toBe(true);
    const member = day1.chains[0]?.members[0]?.participantId ?? '';
    expect(result(day1, member)).toMatchObject({ inLeague: true, chain: { month: 0, turn: null } });
    // Maintenance: enters without withdrawing, full constancy, no improvement; it still ranks.
    expect(result(at(season, 2), member)).toMatchObject({ maintenance: true, complied: true, ptsConstancy: 50, ptsImprovement: 0, improvementRatio: 0 });
    expect(result(at(season, 2), member).rank).not.toBeNull();
    expect(result(day1, member).maintenance).toBe(false);
  });

  it('pays every member of a full chain once, each month to the holder of that turn', () => {
    const chainId = at(season, 1).chains[0]?.id;
    const payouts = season.outs.flatMap(o => o.chainPayouts.filter(p => p.chainId === chainId));
    expect(payouts.map(p => p.month)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(payouts.every(p => p.paidCents === p.potCents + p.topUpCents && p.potCents > 0)).toBe(true);
    expect(new Set(payouts.map(p => p.holderId)).size).toBe(12);
    const finished = at(season, 13).chains.find(c => c.id === chainId);
    expect(finished?.finished).toBe(true);
    expect(finished?.members.every(m => m.paid)).toBe(true);
    const holder = payouts[0]?.holderId ?? '';
    expect(at(season, 13).participants.find(p => p.id === holder)?.achievements).toEqual(expect.arrayContaining(['chainTurn', 'chainComplete']));
  });

  it('moves money without losing a cent: pool + chains = 30% of yield + ads + sponsor + carry', () => {
    let allocated = 0;
    for (const out of season.outs) {
      const p = out.pool;
      expect(p.totalCents + p.chainsCents).toBe(p.yieldCents + p.adsCents + p.sponsorCents + p.carryInCents);
      allocated += p.chainsCents;
    }
    const paid = season.outs.reduce((sum, o) => sum + o.chainPayouts.reduce((s, x) => s + x.paidCents, 0), 0);
    const topUps = season.outs.reduce((sum, o) => sum + o.chainPayouts.reduce((s, x) => s + x.topUpCents, 0), 0);
    const leftover = season.outs.reduce((sum, o) => sum + o.pool.chainLeftoverCents, 0);
    const pending = season.outs.at(-1)?.chains.reduce((sum, c) => sum + c.carryCents, 0) ?? 0;
    expect(paid + leftover + pending).toBe(allocated + topUps);
  });

  it('forms shorter chains near the end and none in the last two days', () => {
    expect(season.outs.flatMap(o => o.chains).every(c => c.formedDay + c.months <= 30)).toBe(true);
    expect(at(season, 29).chainQueue).toEqual([]);
    expect(at(season, 30).chains.filter(c => c.formedDay >= 29)).toEqual([]);
  });

  it('is deterministic', () => {
    const again = run(params, createSimulatedParticipants(1000), 3);
    expect(again.outs.map(o => o.chains)).toEqual(season.outs.slice(0, 3).map(o => o.chains));
  });
});

describe('a real participant at the cap', () => {
  const params = quietV2();
  const others = [real('r2'), real('r3')];
  const base = (over: (day: number) => Record<string, DayActivity> = () => ({})): Run =>
    run(params, [real('r1', { stellarAccount: 'GREAL' }), ...others], 14, day => ({
      r1: entered(day === 1 ? { depositsCents: CAP, completionHour: 2 } : {}),
      r2: entered({ depositsCents: 3000, completionHour: 3 }),
      r3: entered({ depositsCents: 3000, completionHour: 4 }),
      ...over(day),
    }));

  it('joins a chain completed with 11 new simulated participants and plays the league under maintenance', () => {
    const r = base();
    const day1 = at(r, 1);
    expect(day1.chains).toHaveLength(1);
    expect(day1.chains[0]?.members.map(m => m.participantId)).toEqual(['r1', ...Array.from({ length: 11 }, (_, i) => `sim-${i}`)]);
    expect(day1.participants).toHaveLength(14);
    expect(day1.results.filter(x => x.participantId.startsWith('sim-')).every(x => x.maintenance && x.savingsCents >= CAP - 1)).toBe(true);
    expect(result(at(r, 2), 'r1')).toMatchObject({ maintenance: true, complied: true, ptsImprovement: 0 });
    // Behind those who make the effort: r2 saves its objective and scores improvement too.
    expect(result(at(r, 2), 'r2').ptsTotal).toBeGreaterThan(result(at(r, 2), 'r1').ptsTotal);
    expect(result(at(r, 2), 'r2').rank).toBe(1);
  });

  it('gets the turn they choose and collects it, with a Merkle leaf and the chainTurn achievement', () => {
    const r = base(day => (day === 2 ? { r1: entered({ chainTurnChoice: 1 }) } : {}));
    const mine = result(at(r, 2), 'r1');
    expect(mine.chain).toMatchObject({ turn: 1, month: 1, left: false });
    expect(mine.chain?.payoutCents).toBeGreaterThan(0);
    expect(mine.newAchievements).toContain('chainTurn');
    expect(mine.emblems.achievements).toBe(10);
    // One leaf with everything it collects that day: the chain pot and any league prize.
    expect(at(r, 2).merkleLeaves).toEqual([{ index: 0, account: 'GREAL', amountStroops: BigInt((mine.chain?.payoutCents ?? 0) + mine.prizeCents) * STROOPS_PER_CENT }]);
  });

  it('without a choice gets the last turn', () => {
    const r = base();
    expect(result(at(r, 2), 'r1').chain?.turn).toBe(12);
  });

  it('does not collect if they did not enter that day; the pot passes to the next month', () => {
    const r = base(day => (day === 2 ? { r1: entered({ chainTurnChoice: 1, payrollCollected: false }) } : {}));
    const [m1, m2] = [at(r, 2).chainPayouts[0], at(r, 3).chainPayouts[0]];
    expect(m1).toMatchObject({ holderId: 'r1', paidCents: 0 });
    expect(m1?.carryCents).toBe(m1?.potCents);
    expect(m2?.potCents).toBeGreaterThan(m1?.potCents ?? 0);
    expect(m2?.paidCents).toBe(m2?.potCents);
    expect(result(at(r, 2), 'r1').newAchievements).not.toContain('chainTurn');
    // Nor does it comply in the league: maintenance needs entering that day.
    expect(result(at(r, 2), 'r1')).toMatchObject({ maintenance: true, complied: false, ptsConstancy: 0 });
  });

  it('leaves the chain by withdrawing, loses the turn and plays the league again the next day', () => {
    const r = base(day => (day === 2 ? { r1: entered({ chainTurnChoice: 3 }) } : day === 3 ? { r1: entered({ withdrawalsCents: 5000 }) } : {}));
    expect(result(at(r, 3), 'r1').chain).toMatchObject({ left: true, turn: 3 });
    expect(at(r, 4).chainPayouts[0]).toMatchObject({ month: 3, holderId: 'r1', paidCents: 0 });
    expect(result(at(r, 4), 'r1')).toMatchObject({ inLeague: true, chain: { left: true } });
    expect(at(r, 13).participants.find(p => p.id === 'r1')?.achievements).not.toContain('chainComplete');
  });

  it('gives each chain its members\' share of the sponsor, per head', () => {
    const withSponsor = structuredClone(params);
    withSponsor.sponsor.enabled = true;
    const r = run(withSponsor, [real('r1'), real('r2'), real('r3')], 2, day => ({
      r1: entered(day === 1 ? { depositsCents: CAP } : {}),
      r2: entered({ depositsCents: 3000 }),
      r3: entered({ depositsCents: 3000 }),
    }));
    const pool = at(r, 2).pool;
    const sponsor = Math.floor((withSponsor.sponsor.monthlyCents * withSponsor.sponsor.poolShareBps) / 10_000);
    expect(pool.sponsorCents).toBe(sponsor);
    const chainSponsor = Math.floor((sponsor * 12) / (2 + 12));
    expect(at(r, 2).chainPayouts[0]?.potCents).toBe(pool.chainsCents);
    expect(pool.chainsCents).toBeGreaterThanOrEqual(chainSponsor);
  });

  it('stays in the league with v1 rules when not even a 2-month chain fits', () => {
    const r = run(params, [real('r1'), real('r2')], 2, () => ({ r1: entered({ depositsCents: CAP }), r2: entered({ depositsCents: 3000 }) }), '7', 29);
    expect(at(r, 1).chains).toEqual([]);
    expect(at(r, 1).chainQueue).toEqual([]);
    expect(result(at(r, 2), 'r1')).toMatchObject({ inLeague: true, complied: true });
  });
});
