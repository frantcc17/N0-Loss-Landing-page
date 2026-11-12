// Golden test (SPEC.md, phase 1): 24 months of a 1,000-person league with seed 7,
// no sponsor and no scripted loss must match reference/sim_reference.py.
// Fixture regenerated with: python reference/make_golden.py 7 0
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { EmblemsBySource } from '../src/close-month.js';
import { runReferenceSeason } from './helpers.js';
import type { SeasonRun } from './helpers.js';

interface GoldenAgent {
  profile: string;
  prizeCents: number;
  balanceCents: number;
  monthsWon: number;
  monthsTier1: number;
  emblems: EmblemsBySource;
}
interface Golden {
  agents: GoldenAgent[];
  monthly: { month: number; active: number; complied: number; winners: number; poolCents: number }[];
}

const golden = JSON.parse(readFileSync(new URL('./fixtures/golden_s7_p0.json', import.meta.url), 'utf8')) as Golden;
/** One cent, per person and profile (SPEC.md). */
const CENT_TOLERANCE = 1;
/** One cent of emblems at the reference catalogue value of 0.05 € per emblem. */
const EMBLEM_TOLERANCE = 0.2;
const EXACT = 1e-6;
const EMBLEM_KEYS: (keyof EmblemsBySource)[] = ['aspirant', 'constancy', 'improvement', 'streak', 'challenge', 'achievements'];

let run: SeasonRun;
beforeAll(() => {
  run = runReferenceSeason(7, 24);
});

function profileMeans(agents: { profile: string; prizeCents: number; emblems: EmblemsBySource }[]) {
  const by = new Map<string, { n: number; prize: number; emblems: Record<string, number> }>();
  for (const a of agents) {
    const b = by.get(a.profile) ?? { n: 0, prize: 0, emblems: {} };
    b.n += 1;
    b.prize += a.prizeCents;
    for (const k of EMBLEM_KEYS) b.emblems[k] = (b.emblems[k] ?? 0) + a.emblems[k];
    by.set(a.profile, b);
  }
  return by;
}

describe('golden: reference/sim_reference.py, seed 7, 24 months, 1,000 participants', () => {
  it('has the same participants and profiles', () => {
    expect(run.agents.map(a => a.profile)).toEqual(golden.agents.map(a => a.profile));
  });

  it('matches the monthly active, compliance and winner counts exactly', () => {
    for (const g of golden.monthly) {
      const m = run.monthly[g.month - 1];
      expect({ month: g.month, active: m?.active, complied: m?.complied, winners: m?.winners })
        .toEqual({ month: g.month, active: g.active, complied: g.complied, winners: g.winners });
    }
  });

  it('pays the same people in the same months and tier 1', () => {
    run.agents.forEach((a, i) => {
      expect([i, a.monthsWon, a.monthsTier1]).toEqual([i, golden.agents[i]?.monthsWon, golden.agents[i]?.monthsTier1]);
    });
  });

  it('matches the mean prize per profile within one cent', () => {
    const ours = profileMeans(run.agents);
    const ref = profileMeans(golden.agents);
    for (const [profile, r] of ref) {
      const o = ours.get(profile);
      expect(o, profile).toBeDefined();
      expect(Math.abs((o?.prize ?? 0) / r.n - r.prize / r.n), profile).toBeLessThanOrEqual(CENT_TOLERANCE);
    }
  });

  it('matches the mean emblems per profile and source within one cent of value', () => {
    const ours = profileMeans(run.agents);
    const ref = profileMeans(golden.agents);
    for (const [profile, r] of ref) {
      for (const k of EMBLEM_KEYS) {
        const diff = Math.abs((ours.get(profile)?.emblems[k] ?? 0) / r.n - (r.emblems[k] ?? 0) / r.n);
        expect(diff, `${profile} ${k}`).toBeLessThanOrEqual(EMBLEM_TOLERANCE);
      }
    }
  });

  it('matches every rank-independent emblem exactly, per participant', () => {
    run.agents.forEach((a, i) => {
      for (const k of ['constancy', 'improvement', 'streak', 'challenge', 'achievements'] as const) {
        expect(Math.abs(a.emblems[k] - (golden.agents[i]?.emblems[k] ?? Number.NaN)), `${i} ${k}`).toBeLessThan(EXACT);
      }
    });
  });

  it('matches the mean final balance per profile within one cent', () => {
    const sums = new Map<string, { n: number; ours: number; ref: number }>();
    run.agents.forEach((a, i) => {
      const s = sums.get(a.profile) ?? { n: 0, ours: 0, ref: 0 };
      s.n += 1;
      s.ours += a.balanceCents;
      s.ref += golden.agents[i]?.balanceCents ?? Number.NaN;
      sums.set(a.profile, s);
    });
    for (const [profile, s] of sums) expect(Math.abs(s.ours - s.ref) / s.n, profile).toBeLessThanOrEqual(CENT_TOLERANCE);
  });

  // Yield is credited in whole cents each month, so a single balance can drift by
  // about a cent over 24 months against the reference's unrounded euros.
  it('keeps every final balance within two cents', () => {
    run.agents.forEach((a, i) => {
      expect(Math.abs(a.balanceCents - (golden.agents[i]?.balanceCents ?? Number.NaN)), String(i)).toBeLessThanOrEqual(2 * CENT_TOLERANCE);
    });
  });
});
