import { describe, expect, it } from 'vitest';
import { parseParams } from '../src/params.js';
import { PROFILES, getProfile, intendedFlowCents, profileCounts, roundHalfEven } from '../src/profiles.js';
import type { ProfileId } from '../src/profiles.js';
import type { Rng } from '../src/rng.js';
import { loadParams } from './helpers.js';

/** An Rng that returns fixed values in order. */
function fixed(...values: number[]): Rng & { used: number } {
  const stub = {
    used: 0,
    random() {
      const v = values[stub.used];
      stub.used += 1;
      if (v === undefined) throw new Error('No more values');
      return v;
    },
    uniform(low: number, high: number) {
      return low + (high - low) * stub.random();
    },
  };
  return stub;
}
const flow = (id: ProfileId, month: number, rng: Rng) => intendedFlowCents(getProfile(id), month, rng);

describe('profiles', () => {
  it('fills a league of 1,000 with the SPEC weights', () => {
    expect(profileCounts(1000).map(c => [c.profile.id, c.count])).toEqual([
      ['constant', 300], ['improver', 100], ['irregular', 250], ['fragile', 150], ['atCap', 100], ['lateJoiner', 100],
    ]);
    expect(PROFILES.reduce((s, p) => s + p.weight, 0)).toBeCloseTo(1, 12);
  });

  it('always fills exactly the requested places', () => {
    for (const total of [0, 1, 7, 997, 998, 999, 1000]) {
      expect(profileCounts(total).reduce((s, c) => s + c.count, 0)).toBe(total);
    }
    // 999 × weights = 299.7, 99.9, 249.75, 149.85, 99.9, 99.9: the five largest remainders get the missing places.
    expect(profileCounts(999).map(c => c.count)).toEqual([299, 100, 250, 150, 100, 100]);
  });

  it('rounds half to even like Python', () => {
    expect([0.5, 1.5, 2.5, 2.4, 2.6].map(roundHalfEven)).toEqual([0, 2, 2, 2, 3]);
  });

  it('throws for an unknown profile', () => {
    expect(() => getProfile('nobody' as ProfileId)).toThrow(RangeError);
  });

  it('makes the initial deposit in the entry month without drawing', () => {
    const rng = fixed();
    expect(flow('constant', 1, rng)).toBe(10000);
    expect(flow('atCap', 1, rng)).toBe(100000);
    expect(flow('lateJoiner', 13, rng)).toBe(10000);
    expect(rng.used).toBe(0);
  });

  it('constant: the objective, or half 3% of the months', () => {
    expect(flow('constant', 2, fixed(0.5))).toBe(5000);
    expect(flow('constant', 2, fixed(0.02))).toBe(2500);
  });

  it('improver: +10% per quarter times a random 1.00-1.15', () => {
    expect(flow('improver', 2, fixed(0))).toBe(4000);
    expect(flow('improver', 4, fixed(0))).toBe(4400);
    expect(flow('improver', 2, fixed(0.5))).toBe(4300);
  });

  it('irregular: 70% objective, 20% half, 10% nothing', () => {
    expect(flow('irregular', 2, fixed(0.69))).toBe(5000);
    expect(flow('irregular', 2, fixed(0.8))).toBe(2500);
    expect(flow('irregular', 2, fixed(0.95))).toBe(0);
  });

  it('fragile: withdraws 120 one month in eight, otherwise 80% objective and 20% half', () => {
    expect(flow('fragile', 2, fixed(0.1))).toBe(-12000);
    expect(flow('fragile', 2, fixed(0.5, 0.5))).toBe(3000);
    expect(flow('fragile', 2, fixed(0.5, 0.9))).toBe(1500);
  });

  it('at cap: always the objective, without drawing', () => {
    const rng = fixed();
    expect(flow('atCap', 5, rng)).toBe(3000);
    expect(rng.used).toBe(0);
  });
});

describe('parseParams', () => {
  const base = () => structuredClone(loadParams());

  it('accepts config/params.v1.json', () => {
    expect(parseParams(base()).version).toBe('v1');
  });

  it('rejects malformed or inconsistent parameters', () => {
    expect(() => parseParams(null)).toThrow(TypeError);
    const split = base(); split.yield.splitPoolBps = 3500;
    expect(() => parseParams(split)).toThrow(/add up/);
    const user = base(); user.yield.splitUserBps = 5000; user.yield.splitPoolBps = 4000;
    expect(() => parseParams(user)).toThrow(/minimum/);
    const empty = base(); empty.prizes.tiers = [];
    expect(() => parseParams(empty)).toThrow(/tier/);
    const order = base(); order.prizes.tiers = [{ upToBps: 500, weight: 3 }, { upToBps: 100, weight: 5 }];
    expect(() => parseParams(order)).toThrow(/increasing/);
    const cut = base(); cut.prizes.cutBps = 2500;
    expect(() => parseParams(cut)).toThrow(/cut/);
    const emblems = base(); emblems.emblems.split.streak = 0.5;
    expect(() => parseParams(emblems)).toThrow(/Emblem/);
  });
});
