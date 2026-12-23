// Params v4 (SPEC.md "Estrellas de hábito"): four stars that reward the habit, the Fundador and
// Embajador badges outside the stars, real participants first on ties and videos with no pool.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { closeMonth } from '../src/close-month.js';
import type { CloseMonthOutput, DayActivity, MonthResult, ParticipantState } from '../src/close-month.js';
import { isHabitStars, parseParams } from '../src/params.js';
import type { HabitStars, QuarterlyParams } from '../src/params.js';
import type { StarKey } from '../src/quarterly.js';
import { emptyVault } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const v4Text = readFileSync(`${root}config/params.v4.json`, 'utf8');
const loadV4 = (): QuarterlyParams => parseParams(JSON.parse(v4Text)) as QuarterlyParams;
const stars = (): HabitStars => {
  const s = loadV4().stars;
  if (!isHabitStars(s)) throw new Error('v4 must use habit stars');
  return s;
};

function quiet(): QuarterlyParams {
  const p = loadV4();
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

const total = (r: Run, id: string, key: StarKey): number => r.outputs.reduce((s, o) => s + (result(o, id).stars?.[key] ?? 0), 0);
const all = (ids: string[], cents: number) => () => Object.fromEntries(ids.map(id => [id, act(cents)]));

describe('params v4', () => {
  it('matches the params v4 block in SPEC.md exactly', () => {
    const spec = readFileSync(`${root}SPEC.md`, 'utf8');
    const block = /\*\*params v4\*\*[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(spec);
    expect(block?.[1]?.replace(/\r\n/g, '\n')).toBe(v4Text.replace(/\r\n/g, '\n'));
  });

  it('keeps the old stars out: only Mes cumplido, Racha, Paciencia and Listón', () => {
    const r = run(quiet(), [real('a')], 6, all(['a'], 5000));
    for (const o of r.outputs) expect(Object.keys(result(o, 'a').stars ?? {}).sort()).toEqual(['liston', 'mesCumplido', 'paciencia', 'racha']);
  });

  it('rejects habit stars with a streak step of zero', () => {
    const p = loadV4() as unknown as { stars: { racha: { everyMonths: number } } };
    p.stars.racha.everyMonths = 0;
    expect(() => parseParams(p)).toThrow(RangeError);
  });
});

describe('habit stars', () => {
  it('Mes cumplido: one per month you comply with an action, none the month you fail', () => {
    const r = run(quiet(), [real('a')], 4, day => ({ a: act(day === 3 ? 0 : 5000) }));
    expect(r.outputs.map(o => result(o, 'a').stars?.mesCumplido)).toEqual([1, 1, 0, 1].map(x => x * stars().mesCumplido));
  });

  it('Racha: two stars each time the streak reaches a multiple of three months', () => {
    const r = run(quiet(), [real('a')], 7, all(['a'], 5000));
    expect(r.outputs.map(o => result(o, 'a').stars?.racha)).toEqual([0, 0, 2, 0, 0, 2, 0]);
    expect(total(r, 'a', 'racha')).toBe(2 * stars().racha.stars);
  });

  it('Paciencia: three stars a quarter to each aspirant without a slot, none to winners or to who failed', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const r = run(quiet(), [...ids.map(id => real(id)), real('out')], 3, day => ({ ...all(ids, 5000)(), out: act(day === 2 ? 0 : 5000) }));
    const close = r.outputs[2];
    const winners = ids.filter(id => result(close, id).winner);
    expect(winners).toHaveLength(3);
    for (const id of ids) expect(result(close, id).stars?.paciencia).toBe(result(close, id).winner ? 0 : stars().paciencia);
    expect(result(close, 'out').stars?.paciencia).toBe(0);
    expect(result(r.outputs[1], 'p0').stars?.paciencia).toBe(0);
  });

  it('Listón: the quarter objective must be 10% over the highest of the previous 12 months, not just last quarter', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const p = quiet();
    // Quarter 1 at 40 €, quarter 2 down to 30 €, quarter 3 at 33 €: 10% over quarter 2 but below 40 €.
    const q1 = run(p, ids.map(id => real(id, { objectiveCents: 4000 })), 3, all(ids, 6000));
    const down = q1.participants.map(x => ({ ...x, objectiveCents: 3000 }));
    const q2 = run(p, down, 3, all(ids, 6000), 4, { ...q1, participants: down });
    const up = q2.participants.map(x => ({ ...x, objectiveCents: x.id === 'p0' ? 3300 : x.id === 'p1' ? 4400 : 3000 }));
    const q3 = run(p, up, 3, all(ids, 6000), 7, { ...q2, participants: up });
    const close = q3.outputs[8];
    expect(result(close, 'p0').quarter?.liston).toBe(false);
    expect(result(close, 'p1').quarter?.liston).toBe(true);
    expect(result(close, 'p1').stars?.liston).toBe(stars().liston);
  });

  it('records the Fundador achievement for a real participant with no stars attached', () => {
    const r = run(quiet(), [real('a')], 1, all(['a'], 5000));
    const first = result(r.outputs[0], 'a');
    expect(first.newAchievements).toContain('founder');
    expect(Object.values(first.stars ?? {}).reduce((s, v) => s + (v ?? 0), 0)).toBe(stars().mesCumplido);
  });
});

describe('ties and videos', () => {
  it('within a rung and the same quarters without prize, real participants come before simulated ones', () => {
    const p = quiet();
    const sims = ['s0', 's1', 's2'].map((id, i) => real(id, { simProfile: 'atCap', simIndex: i }));
    const reals = ['r0'].map(id => real(id));
    const r = run(p, [...sims, ...reals], 3, all(['r0'], 5000));
    const close = r.outputs[2];
    // Four aspirants, 30% of the league: one slot. Without the rule the earliest simulated one wins.
    expect(close?.pool.quarter?.winners).toBe(1);
    expect(result(close, 'r0').winner).toBe(true);
    const off = quiet();
    off.quarterly.realFirstOnTies = false;
    const r2 = run(off, [...sims, ...reals], 3, all(['r0'], 5000));
    expect(result(r2.outputs[2], 'r0').winner).toBe(false);
  });

  it('videos add nothing to the pool', () => {
    const go = (ads: number) => run(quiet(), [real('a'), real('b')], 3, () => ({ a: act(5000, { adsCompleted: ads }), b: act(5000) }));
    const withAds = go(10);
    const without = go(0);
    expect(withAds.outputs.map(o => o.pool.adsCents)).toEqual([0, 0, 0]);
    expect(withAds.outputs.map(o => o.pool.totalCents)).toEqual(without.outputs.map(o => o.pool.totalCents));
  });
});
