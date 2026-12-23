// Quarterly model (params v3, SPEC.md "Modelo trimestral"): rules checked with small leagues of
// real participants and no sponsor, ads or shocks, so each test controls the numbers.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { closeMonth } from '../src/close-month.js';
import type { CloseMonthOutput, DayActivity, MonthResult, ParticipantState } from '../src/close-month.js';
import { parseParams } from '../src/params.js';
import type { QuarterlyParams, StarsV3 } from '../src/params.js';
import { divideSlots, rungOf, streakAfterFailure } from '../src/quarterly.js';
import { emptyVault } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const v3Text = readFileSync(`${root}config/params.v3.json`, 'utf8');
const loadV3 = (): QuarterlyParams => parseParams(JSON.parse(v3Text)) as QuarterlyParams;
const v3Stars = (): StarsV3 => loadV3().stars as StarsV3;

function quiet(): QuarterlyParams {
  const p = loadV3();
  p.sponsor.enabled = false;
  p.events.shocks = [];
  return p;
}

function real(id: string, over: Partial<ParticipantState> = {}): ParticipantState {
  return {
    id, simProfile: null, simIndex: null, stellarAccount: null, excludedFromPrizes: false, joinedDay: 1,
    objectiveCents: 3000, shares: 0, streak: 0, netHistoryCents: [], bestAvg3Cents: 0, maxSavingsCents: 0, achievements: [], ...over,
  };
}

const act = (depositsCents: number, over: Partial<DayActivity> = {}): DayActivity => ({ depositsCents, withdrawalsCents: 0, completionHour: 1, adsCompleted: 0, payrollCollected: true, ...over });

interface Run { outputs: CloseMonthOutput[]; vault: VaultState; participants: ParticipantState[] }

/** Runs `days` closes from day `from`, feeding each close the previous state and carry. */
function run(params: QuarterlyParams, participants: ParticipantState[], days: number, activity: (day: number) => Record<string, DayActivity>, from = 1, start?: Run): Run {
  let state = start ?? { outputs: [], vault: emptyVault(), participants };
  for (let day = from; day < from + days; day += 1) {
    const carry = state.outputs[state.outputs.length - 1]?.pool.carryOutCents ?? 0;
    const out = closeMonth({ params, cohort: { id: 'c', seed: '1', day }, vault: state.vault, participants: state.participants, realActivity: activity(day), carryInCents: carry });
    state = { outputs: [...state.outputs, out], vault: out.vault, participants: out.participants };
  }
  return state;
}

const result = (out: CloseMonthOutput | undefined, id: string): MonthResult => {
  const r = out?.results.find(x => x.participantId === id);
  if (!r) throw new Error(`No result for ${id}`);
  return r;
};

describe('the streak ladder', () => {
  const rungs = loadV3().quarterly.rungs;

  it('places a streak on its rung: 3-5 is 1, 6-8 is 2, 9-11 is 3, 12 or more is 4', () => {
    expect([0, 2, 3, 5, 6, 8, 9, 11, 12, 20].map(s => rungOf(s, rungs))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('drops a failed month to the start of the rung below, never to zero from the top', () => {
    expect([12, 15, 9, 7, 6, 4, 3, 2].map(s => streakAfterFailure(s, rungs))).toEqual([9, 9, 6, 3, 3, 0, 0, 0]);
  });
});

describe('divisions by rung', () => {
  it('shares the slots in proportion to the aspirants of each rung and adds up', () => {
    expect(divideSlots(30, [60, 30, 10, 0])).toEqual([18, 9, 3, 0]);
    const slots = divideSlots(7, [5, 5, 5, 5]);
    expect(slots.reduce((a, b) => a + b, 0)).toBe(7);
    // Ties in the remainder go to the higher rung.
    expect(slots).toEqual([1, 2, 2, 2]);
  });

  it('never gives a rung more slots than aspirants, nor more slots than aspirants overall', () => {
    expect(divideSlots(10, [1, 2, 0, 0])).toEqual([1, 2, 0, 0]);
    expect(divideSlots(0, [4, 4])).toEqual([0, 0]);
  });
});

describe('a quarter of the challenge', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  const everyone = (cents: number) => () => Object.fromEntries(ids.map(id => [id, act(cents)]));

  it('builds the pool for three months and pays it only at the quarter close', () => {
    const r = run(quiet(), ids.map(id => real(id, { stellarAccount: `G${id.toUpperCase()}` })), 3, everyone(5000));
    const [d1, d2, d3] = r.outputs;
    expect(d1?.pool.distributedCents).toBe(0);
    expect(d2?.pool.distributedCents).toBe(0);
    expect(d1?.merkleLeaves).toEqual([]);
    expect(d2?.pool.carryInCents).toBe(d1?.pool.carryOutCents);
    // 10 aspirants, 30% of the league collects: 3 winners, and the leaves are theirs.
    expect(d3?.pool.quarter).toMatchObject({ quarter: 1, close: true, aspirants: 10, baseSlots: 3, extraSlots: 0, winners: 3 });
    expect(d3?.results.filter(x => x.winner)).toHaveLength(3);
    expect(d3?.merkleLeaves).toHaveLength(3);
    expect((d3?.pool.distributedCents ?? 0) + (d3?.pool.carryOutCents ?? 0)).toBe(d3?.pool.totalCents);
  });

  it('needs every month of the quarter: one month short and you are not an aspirant', () => {
    const r = run(quiet(), ids.map(id => real(id)), 3, day => ({ ...everyone(5000)(), a: act(day === 2 ? 1000 : 5000) }));
    const a = result(r.outputs[2], 'a');
    expect(a.quarter).toMatchObject({ aspirant: false, compliedMonths: 2 });
    expect(a.winner).toBe(false);
  });

  it('rotates: inside a rung, whoever has waited more quarters for a prize goes first', () => {
    const r = run(quiet(), ids.map(id => real(id)), 6, everyone(5000));
    const first = new Set(r.outputs[2]?.results.filter(x => x.winner).map(x => x.participantId));
    const second = new Set(r.outputs[5]?.results.filter(x => x.winner).map(x => x.participantId));
    expect(first.size).toBe(3);
    expect([...second].some(id => first.has(id))).toBe(false);
    expect(result(r.outputs[5], [...second][0] ?? '').quarter?.quartersWithoutPrize).toBe(1);
  });

  it('weighs the prize by the rung: a longer streak collects more from the same pool', () => {
    // Five arrive with 9 months of streak (rung 4 after this quarter), five start from zero (rung 1).
    const people = ids.map((id, i) => real(id, { streak: i < 5 ? 9 : 0 }));
    const r = run(quiet(), people, 3, everyone(5000));
    const close = r.outputs[2];
    // 3 slots for two rungs of 5 aspirants: 1.5 each, and the tied remainder goes to the higher rung.
    expect(close?.pool.quarter?.divisions).toEqual([{ rung: 1, aspirants: 5, slots: 1 }, { rung: 2, aspirants: 0, slots: 0 }, { rung: 3, aspirants: 0, slots: 0 }, { rung: 4, aspirants: 5, slots: 2 }]);
    const winners = close?.results.filter(x => x.winner) ?? [];
    const top = winners.filter(x => x.quarter?.rung === 4);
    const low = winners.filter(x => x.quarter?.rung === 1);
    expect(top).toHaveLength(2);
    expect(low).toHaveLength(1);
    expect(top[0]?.prizeCents).toBeGreaterThan((low[0]?.prizeCents ?? 0) * 7);
  });

  it('keeps out who is excluded from prizes and who lacks the minimum balance', () => {
    const team = real('team', { excludedFromPrizes: true });
    // 3 × 16 = 48 nEUR saved: the objective, but under the 50 nEUR minimum balance.
    const small = real('small', { objectiveCents: 1600 });
    const r = run(quiet(), [team, small, ...ids.map(id => real(id))], 3, () => ({ ...everyone(5000)(), team: act(5000), small: act(1600) }));
    expect(result(r.outputs[2], 'team')).toMatchObject({ complied: true, winner: false, quarter: { aspirant: false } });
    expect(result(r.outputs[2], 'small')).toMatchObject({ complied: true, winner: false, quarter: { aspirant: false } });
  });
});

describe('closed shortcuts', () => {
  it('money put back after a withdrawal does not count as new saving', () => {
    const r = run(quiet(), [real('a')], 3, day => ({ a: day === 1 ? act(10000) : day === 2 ? act(0, { withdrawalsCents: 5000 }) : act(8000) }));
    const d3 = result(r.outputs[2], 'a');
    // 80 deposited, 50 of them just return the withdrawal: 30 count, the objective.
    expect(d3.quarter).toMatchObject({ countedCents: 3000, recycledCents: 0 });
    expect(d3.complied).toBe(true);
    const short = run(quiet(), [real('a')], 3, day => ({ a: day === 1 ? act(10000) : day === 2 ? act(0, { withdrawalsCents: 5000 }) : act(6000) }));
    expect(result(short.outputs[2], 'a')).toMatchObject({ complied: false, quarter: { countedCents: 1000 } });
  });

  it('at the cap you comply without saving, but Órbita needs an action that month', () => {
    const params = quiet();
    const cap = params.caps.perAccountCents;
    const r = run(params, [real('active'), real('passive')], 3, day => ({
      active: act(day === 1 ? cap : 0, { payrollCollected: true }),
      passive: day === 1 ? act(cap) : act(0, { payrollCollected: false }),
    }));
    expect(result(r.outputs[1], 'passive')).toMatchObject({ atCap: true, complied: true });
    // Months that earn Órbita: the active one all three, the passive one only the month it saved.
    expect(result(r.outputs[2], 'active').quarter?.orbitaMonths).toBe(3);
    expect(result(r.outputs[2], 'passive').quarter?.orbitaMonths).toBe(1);
  });

  it('gives Regreso at most once every 12 months, however often you fail on purpose', () => {
    const r = run(quiet(), [real('a')], 24, day => ({ a: act(day % 2 === 0 ? 0 : 5000) }));
    const regreso = r.outputs.map(o => result(o, 'a').stars?.regreso ?? 0);
    expect(regreso.reduce((a, b) => a + b, 0)).toBe(2 * v3Stars().regreso);
  });
});

describe('stars', () => {
  it('Punto de partida, Constelación and Fundador come once; Fundador only for real participants', () => {
    const r = run(quiet(), [real('a')], 6, () => ({ a: act(5000) }));
    const total = (key: 'puntoPartida' | 'constelacion' | 'fundador') => r.outputs.reduce((s, o) => s + (result(o, 'a').stars?.[key] ?? 0), 0);
    const stars = v3Stars();
    expect(total('puntoPartida')).toBe(stars.puntoPartida);
    expect(total('fundador')).toBe(stars.fundador);
    expect(total('constelacion')).toBe((stars.constelacion[0]?.stars ?? 0) + (stars.constelacion[1]?.stars ?? 0));
  });

  it('pays Órbita at the quarter close, except in a quarter with a cash prize', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const r = run(quiet(), ids.map(id => real(id)), 3, () => Object.fromEntries(ids.map(id => [id, act(5000)])));
    const close = r.outputs[2];
    for (const id of ids) {
      const x = result(close, id);
      expect(x.stars?.orbita).toBe(x.winner ? 0 : 3 * v3Stars().orbita);
    }
    expect(result(r.outputs[1], 'a').stars?.orbita).toBe(0);
  });

  it('raising the objective 10% over last quarter and keeping it gives the listón: stars and ×1.25 weight', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const first = run(quiet(), ids.map(id => real(id)), 3, () => Object.fromEntries(ids.map(id => [id, act(5000)])));
    const raised = first.participants.map(p => (p.id === 'a' ? { ...p, objectiveCents: 3300 } : p));
    const second = run(quiet(), raised, 3, () => Object.fromEntries(ids.map(id => [id, act(5000)])), 4, { ...first, participants: raised });
    const a = result(second.outputs[5], 'a');
    // Rung 2 after six months: weight 2, times 1.25.
    expect(a.quarter).toMatchObject({ liston: true, rung: 2, weight: 2.5 });
    expect(a.stars?.liston).toBe(v3Stars().liston);
    expect(result(second.outputs[5], 'b').quarter?.liston).toBe(false);
  });
});

describe('the sponsor buys extra slots', () => {
  it('adds slots at the average prize of the league and spends what fills them', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
    const params = quiet();
    const withSponsor = loadV3();
    withSponsor.events.shocks = [];
    const without = run(params, ids.map(id => real(id)), 3, () => Object.fromEntries(ids.map(id => [id, act(5000)])));
    const withIt = run(withSponsor, ids.map(id => real(id)), 3, () => Object.fromEntries(ids.map(id => [id, act(5000)])));
    expect(without.outputs[2]?.pool.quarter?.winners).toBe(6);
    expect(withIt.outputs[2]?.pool.quarter?.extraSlots).toBeGreaterThan(0);
    expect(withIt.outputs[2]?.pool.quarter?.winners).toBe(Math.min(20, 6 + (withIt.outputs[2]?.pool.quarter?.extraSlots ?? 0)));
  });
});

describe('params v3', () => {
  it('matches the params v3 block in SPEC.md exactly', () => {
    const spec = readFileSync(`${root}SPEC.md`, 'utf8');
    const block = /\*\*params v3\*\*[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(spec);
    expect(block?.[1]?.replace(/\r\n/g, '\n')).toBe(v3Text.replace(/\r\n/g, '\n'));
  });

  it('is deterministic: the same input gives the same output', () => {
    const go = () => run(quiet(), [real('a'), real('b')], 3, () => ({ a: act(5000), b: act(4000) }));
    expect(JSON.stringify(go().outputs, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))).toBe(
      JSON.stringify(go().outputs, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)),
    );
  });

  it('rejects a cap above the played league and a challenge that does not end on a quarter close', () => {
    const bad = (change: (p: QuarterlyParams) => void) => () => {
      const p = loadV3();
      change(p);
      return parseParams(p);
    };
    expect(bad(p => { p.caps.perAccountCents = 200000; })).toThrow(RangeError);
    expect(bad(p => { p.demo.days = 31; })).toThrow(RangeError);
    expect(bad(p => { p.quarterly.rungs = [{ fromMonths: 3, weight: 2 }, { fromMonths: 6, weight: 1 }]; })).toThrow(RangeError);
    expect(bad(p => { p.quarterly.league = 'none'; })).toThrow(RangeError);
  });
});
