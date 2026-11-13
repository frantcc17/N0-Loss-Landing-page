// Simulated participant profiles (SPEC.md, "Participantes simulados").
// The monthly behaviour reproduces reference/sim_reference.py `intended_flow`,
// including the order of random draws, so the golden tests can match it.

import type { Rng } from './rng.js';

export type ProfileId = 'constant' | 'improver' | 'irregular' | 'fragile' | 'atCap' | 'lateJoiner';

export interface ProfileDefinition {
  id: ProfileId;
  /** Display name used in the reference and on the verification page. */
  label: string;
  /** Share of the simulated participants. */
  weight: number;
  objectiveCents: number;
  /** Movement of the first month. */
  initialDepositCents: number;
  /** Simulated month in which the participant joins. */
  entryMonth: number;
  adsPerDay: number;
  /** Probability that the completion time falls in the early window. */
  earlyProbability: number;
}

export const PROFILES: readonly ProfileDefinition[] = [
  { id: 'constant', label: 'Constante', weight: 0.3, objectiveCents: 5000, initialDepositCents: 10000, entryMonth: 1, adsPerDay: 1.0, earlyProbability: 0.7 },
  { id: 'improver', label: 'Mejorador', weight: 0.1, objectiveCents: 4000, initialDepositCents: 10000, entryMonth: 1, adsPerDay: 1.0, earlyProbability: 0.6 },
  { id: 'irregular', label: 'Irregular', weight: 0.25, objectiveCents: 5000, initialDepositCents: 10000, entryMonth: 1, adsPerDay: 0.6, earlyProbability: 0.3 },
  { id: 'fragile', label: 'Frágil', weight: 0.15, objectiveCents: 3000, initialDepositCents: 5000, entryMonth: 1, adsPerDay: 0.6, earlyProbability: 0.3 },
  { id: 'atCap', label: 'A tope', weight: 0.1, objectiveCents: 3000, initialDepositCents: 100000, entryMonth: 1, adsPerDay: 0.3, earlyProbability: 0.5 },
  { id: 'lateJoiner', label: 'Llega en el mes 13', weight: 0.1, objectiveCents: 5000, initialDepositCents: 10000, entryMonth: 13, adsPerDay: 1.0, earlyProbability: 0.7 },
];

/** Hours of the day in which an "early" completion falls (SPEC: first 5 hours). */
export const EARLY_WINDOW_HOURS = 5;
/** Length of the completion window in the demo: one day. The reference uses 30 (days of a month). */
export const DEFAULT_COMPLETION_WINDOW_HOURS = 24;

// Behaviour constants of the profiles (SPEC.md table, reference/sim_reference.py).
const CONSTANT_HALF_MONTH_PROBABILITY = 0.03;
const IMPROVER_QUARTERLY_STEP = 0.1;
const IMPROVER_EXTRA_MIN = 1.0;
const IMPROVER_EXTRA_MAX = 1.15;
const IRREGULAR_FULL_PROBABILITY = 0.7;
const IRREGULAR_HALF_UPPER = 0.9;
const FRAGILE_WITHDRAWAL_PROBABILITY = 1 / 8;
const FRAGILE_WITHDRAWAL_CENTS = 12000;
const FRAGILE_FULL_PROBABILITY = 0.8;

export function getProfile(id: ProfileId): ProfileDefinition {
  const profile = PROFILES.find(p => p.id === id);
  if (!profile) throw new RangeError(`Unknown profile ${id}`);
  return profile;
}

/** Round half to even, as Python's built-in round(). */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

/**
 * Number of simulated participants of each profile for `total` places, always adding up
 * to `total` (largest remainder; ties go to the earlier profile). For 1,000 it gives the
 * reference's exact split.
 */
export function profileCounts(total: number): { profile: ProfileDefinition; count: number }[] {
  const exact = PROFILES.map(profile => total * profile.weight);
  const counts = exact.map(x => Math.floor(x + 1e-9));
  let missing = total - counts.reduce((sum, c) => sum + c, 0);
  const order = exact.map((x, i) => ({ i, rest: x - Math.floor(x + 1e-9) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (missing <= 0) break;
    counts[i] = (counts[i] ?? 0) + 1;
    missing -= 1;
  }
  return PROFILES.map((profile, i) => ({ profile, count: counts[i] ?? 0 }));
}

/**
 * Net movement (cents) that a simulated participant intends this month, before
 * the cap and the available balance. Positive = deposit, negative = withdrawal.
 * Draws from `rng` in the same order as the reference.
 */
export function intendedFlowCents(profile: ProfileDefinition, month: number, rng: Rng): number {
  if (month === profile.entryMonth) return profile.initialDepositCents;
  // Amounts are computed in euros, like the reference, and converted to whole cents.
  const objective = profile.objectiveCents / 100;
  let euros: number;
  switch (profile.id) {
    case 'constant':
    case 'lateJoiner':
      euros = rng.random() > CONSTANT_HALF_MONTH_PROBABILITY ? objective : objective * 0.5;
      break;
    case 'improver': {
      const step = 1 + IMPROVER_QUARTERLY_STEP * Math.floor((month - 1) / 3);
      euros = objective * step * rng.uniform(IMPROVER_EXTRA_MIN, IMPROVER_EXTRA_MAX);
      break;
    }
    case 'irregular': {
      const r = rng.random();
      euros = r < IRREGULAR_FULL_PROBABILITY ? objective : r < IRREGULAR_HALF_UPPER ? objective * 0.5 : 0;
      break;
    }
    case 'fragile':
      if (rng.random() < FRAGILE_WITHDRAWAL_PROBABILITY) return -FRAGILE_WITHDRAWAL_CENTS;
      euros = rng.random() < FRAGILE_FULL_PROBABILITY ? objective : objective * 0.5;
      break;
    case 'atCap':
      euros = objective;
      break;
  }
  return Math.round(euros * 100);
}
