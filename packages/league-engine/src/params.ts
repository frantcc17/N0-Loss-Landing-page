// Typed view of config/params.v1.json. Amounts are in nEUR cents and
// percentages in basis points (10_000 = 100%), as in SPEC.md.

export interface PrizeTier {
  /** Upper bound of the rank percentile (k / active participants), in basis points. */
  upToBps: number;
  weight: number;
}

export type TieBreak = 'earliest_completion' | 'equal_split';

export interface Shock {
  day: number;
  type: 'expense' | 'bonus' | 'vault_loss';
  cents?: number;
  bps?: number;
  label: string;
}

export interface Params {
  version: string;
  demo: {
    days: number;
    firstSimulatedMonth: number;
    timezone: string;
    closeHourLocal: number;
    payrollCents: number;
    sessionExpiryDays: number;
    participantsPerLeague: number;
    cohortCadence: string;
    controlShareBps: number;
  };
  yield: {
    annualBps: number;
    investedBps: number;
    splitUserBps: number;
    splitPoolBps: number;
    splitTreasuryBps: number;
    minUserBps: number;
  };
  caps: {
    perAccountCents: number;
    vaultTotalCents: number;
    minObjectiveCents: number;
    minBalanceForPrizeCents: number;
  };
  ads: {
    maxPerDay: number;
    poolCentsPerDemoAd: number;
    realValueCentsPerView: number;
    poolShareBps: number;
  };
  /** v2: the Bote fundador, funded by real rewarded ads; who qualifies for the first real league. */
  founderPot?: {
    /** Real days with activity in the challenge needed to qualify. */
    requiredActiveDays: number;
  };
  sponsor: {
    enabled: boolean;
    name: string;
    monthlyCents: number;
    poolShareBps: number;
  };
  score: {
    constancyMax: number;
    improvementMax: number;
    streakMax: number;
    streakCapMonths: number;
    improvementLookbackMonths: number;
    improvementZeroRatio: number;
    improvementFullRatio: number;
    /** v2: failed months per simulated quarter (months 1-3, 4-6...) that freeze the streak instead of breaking it. */
    streakGracePerQuarter?: number;
    /** v2: from month 6, after a bad spell, improvement also measures months complied in the last 3 against the spell. */
    habitImprovement?: boolean;
  };
  prizes: {
    cutBps: number;
    tiers: PrizeTier[];
    tieBreak: TieBreak;
    claimWindowDays: number;
  };
  emblems: {
    perWinner: number;
    split: { aspirant: number; constancy: number; improvement: number; streak: number };
    capPerPersonCategoryShare: number;
    improvementMinRatio: number;
    streakMinMonths: number;
    doubleDays: number[];
    calendarChallenge: number;
    /** v2: emblems for complying again after the streak broke, at most once per simulated quarter. */
    comeback?: number;
    achievements: {
      firstMonth: number;
      streak3: number;
      streak6: number;
      streak12: number;
      firstMaxImprovement: number;
      firstTier1: number;
    };
  };
  events: {
    shocks: Shock[];
    calendar: string[];
  };
  antiAttack: {
    tieBreakEqualSplit: boolean;
    objectiveFloorOfAvgBps: number;
    improvementVsHighWater: boolean;
    /** v2: "alternate_by_cohort" applies these values to even cohorts only. */
    assignment?: 'all' | 'alternate_by_cohort';
    /** v2: with alternate_by_cohort, the fixes that odd cohorts run without; the rest apply to every cohort. */
    experiment?: AntiAttackFix[];
  };
  /** v2: the chain for participants at the cap ("Cadena del tope"). */
  chain?: {
    enabled: boolean;
    size: number;
    months: number;
    minMonths: number;
    sponsorShare: 'per_capita';
    unchosenTurn: 'latest_free';
    achievements: { chainTurn: number; chainComplete: number };
    /**
     * Floor of the pot when it is collected: the league's average prize per complier that day
     * times the chain's members, topped up from the sponsor's treasury share.
     */
    floor?: 'league_complier_average';
  };
}

export type AntiAttackFix = 'tieBreakEqualSplit' | 'objectiveFloorOfAvgBps' | 'improvementVsHighWater';

/** antiAttack with every fix off, as in v1. */
export const ANTI_ATTACK_OFF = { tieBreakEqualSplit: false, objectiveFloorOfAvgBps: 0, improvementVsHighWater: false } as const;

/**
 * Parameters a cohort plays with. With `assignment: "alternate_by_cohort"`, the
 * anti-attack fixes apply to even cohort numbers and odd ones run without them.
 */
export function paramsForCohort(params: Params, cohortNumber: number): { params: Params; antiAttack: boolean } {
  const a = params.antiAttack;
  const on = (fix: AntiAttackFix): boolean => (fix === 'objectiveFloorOfAvgBps' ? a.objectiveFloorOfAvgBps > 0 : a[fix]);
  const fixes: AntiAttackFix[] = a.experiment ?? ['tieBreakEqualSplit', 'objectiveFloorOfAvgBps', 'improvementVsHighWater'];
  const anyFix = fixes.some(on);
  if (a.assignment !== 'alternate_by_cohort' || cohortNumber % 2 === 0) return { params, antiAttack: anyFix };
  // Odd cohorts: the experiment's fixes off, as in v1; the others stay.
  const off = { ...a };
  for (const fix of fixes) Object.assign(off, { [fix]: ANTI_ATTACK_OFF[fix] });
  return { params: { ...params, antiAttack: off }, antiAttack: false };
}

const BPS = 10_000;

/** Validates the invariants the engine relies on and returns the params typed. */
export function parseParams(raw: unknown): Params {
  const params = raw as Params;
  if (typeof params !== 'object' || params === null || typeof params.version !== 'string') {
    throw new TypeError('Params must be an object with a version');
  }
  const { splitUserBps, splitPoolBps, splitTreasuryBps, minUserBps } = params.yield;
  if (splitUserBps + splitPoolBps + splitTreasuryBps !== BPS) {
    throw new RangeError('Yield split must add up to 10000 bps');
  }
  if (splitUserBps < minUserBps) throw new RangeError('Saver share is below the minimum');
  const tiers = params.prizes.tiers;
  if (tiers.length === 0) throw new RangeError('At least one prize tier is required');
  for (let i = 1; i < tiers.length; i += 1) {
    if ((tiers[i]?.upToBps ?? 0) <= (tiers[i - 1]?.upToBps ?? 0)) throw new RangeError('Prize tiers must be increasing');
  }
  if ((tiers[tiers.length - 1]?.upToBps ?? 0) !== params.prizes.cutBps) {
    throw new RangeError('The last prize tier must end at the cut');
  }
  const split = params.emblems.split;
  if (Math.abs(split.aspirant + split.constancy + split.improvement + split.streak - 1) > 1e-9) {
    throw new RangeError('Emblem split must add up to 1');
  }
  const chain = params.chain;
  if (chain) {
    if (!Number.isInteger(chain.minMonths) || chain.minMonths < 2) throw new RangeError('A chain needs at least 2 months');
    if (chain.months !== chain.size) throw new RangeError('A chain has one month per member');
    if (chain.months < chain.minMonths) throw new RangeError('Chain months must reach the minimum');
  }
  return params;
}
