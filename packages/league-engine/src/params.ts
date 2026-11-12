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
  };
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
  return params;
}
