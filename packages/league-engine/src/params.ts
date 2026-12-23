// Typed view of config/params.v*.json. Amounts are in nEUR cents and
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

/** Blocks every params version shares: the demo world, money, ads, sponsor and events. */
export interface BaseParams {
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
    /**
     * v4: Madrid date (YYYY-MM-DD) of a joint start. Who starts before it reserves a place in the
     * cohort of that date; from that date on, everyone starts the same day (SPEC.md, "Cohorte de enero").
     */
    scheduledStart?: string;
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
  /** v2: the Premio fundador, which N0Loss funds at least once a year; who qualifies for it. */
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
  events: {
    shocks: Shock[];
    calendar: string[];
  };
}

/** v1 and v2: monthly ranking by points, emblems per winner and, in v2, the chain at the cap. */
export interface MonthlyParams extends BaseParams {
  model?: 'monthly';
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

/** A rung of the streak ladder: from `fromMonths` of streak, prizes weigh `weight`. */
export interface Rung {
  fromMonths: number;
  weight: number;
}

/** A league by savings: the share of the league that collects each quarter. */
export interface LeagueDefinition {
  id: string;
  name: string;
  fromCents: number;
  upToCents: number;
  slotsBps: number;
}

/** v3: quarterly prize by streak rung and turn, stars for everyone who complies (SPEC.md, "Modelo trimestral"). */
export interface QuarterlyParams extends BaseParams {
  model: 'quarterly';
  prizes: { claimWindowDays: number };
  quarterly: {
    monthsPerQuarter: number;
    /** League the challenge plays (its cap keeps everyone in it). */
    league: string;
    rungs: Rung[];
    /** Raising the objective at least this much over the last quarter's ("el listón")... */
    listonRaiseBps: number;
    /** ...and keeping it all quarter multiplies the prize weight by this. */
    listonWeightBps: number;
    /** Real product only: a week counts with a deposit of this share of the monthly objective. A month is a day in the challenge. */
    weeklyMinBps: number;
    /** The sponsor's pool share buys extra prize slots at the league's average prize. */
    sponsorBuysSlots: boolean;
    /** v4: within a rung and the same turn, a real participant goes before a simulated one. */
    realFirstOnTies?: boolean;
  };
  leagues: LeagueDefinition[];
  stars: StarsV3 | HabitStars;
  /** v4: badges that are shown but never redeemed (SPEC.md, "Estrellas e insignias"). */
  badges?: { embajadorMonths: number };
}

/** v3 stars: Órbita, Punto de partida, Constelación, Listón, Regreso and Fundador. */
export interface StarsV3 {
  orbita: number;
  puntoPartida: number;
  constelacion: { months: number; stars: number }[];
  liston: number;
  regreso: number;
  regresoEveryMonths: number;
  fundador: number;
}

/**
 * v4 stars, only for complied months and bounded in time so they cannot be farmed: Mes cumplido,
 * Racha (each multiple of everyMonths of streak), Paciencia (an aspirant with no slot) and Listón
 * (against the highest objective of the last listonLookbackMonths months).
 */
export interface HabitStars {
  scheme: 'habit';
  mesCumplido: number;
  racha: { everyMonths: number; stars: number };
  paciencia: number;
  liston: number;
  listonLookbackMonths: number;
}

export function isHabitStars(stars: StarsV3 | HabitStars): stars is HabitStars {
  return (stars as HabitStars).scheme === 'habit';
}

export type Params = MonthlyParams | QuarterlyParams;

export function isQuarterly(params: Params): params is QuarterlyParams {
  return params.model === 'quarterly';
}

/** The league a quarterly cohort plays. */
export function playedLeague(params: QuarterlyParams): LeagueDefinition {
  const league = params.leagues.find(l => l.id === params.quarterly.league);
  if (!league) throw new RangeError(`Unknown league ${params.quarterly.league}`);
  return league;
}

export type AntiAttackFix = 'tieBreakEqualSplit' | 'objectiveFloorOfAvgBps' | 'improvementVsHighWater';

/** antiAttack with every fix off, as in v1. */
export const ANTI_ATTACK_OFF = { tieBreakEqualSplit: false, objectiveFloorOfAvgBps: 0, improvementVsHighWater: false } as const;

/**
 * Parameters a cohort plays with. With `assignment: "alternate_by_cohort"`, the
 * anti-attack fixes apply to even cohort numbers and odd ones run without them.
 */
export function paramsForCohort(params: Params, cohortNumber: number): { params: Params; antiAttack: boolean } {
  // v3 has no anti-attack experiment: its fixes are part of the rules for every cohort.
  if (isQuarterly(params)) return { params, antiAttack: false };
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
  if (isQuarterly(params)) return parseQuarterly(params);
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

function parseQuarterly(params: QuarterlyParams): QuarterlyParams {
  const q = params.quarterly;
  if (!Number.isInteger(q.monthsPerQuarter) || q.monthsPerQuarter < 1) throw new RangeError('A quarter needs at least one month');
  if (params.demo.days % q.monthsPerQuarter !== 0) throw new RangeError('The challenge must end on a quarter close');
  if (q.rungs.length === 0) throw new RangeError('At least one rung is required');
  for (let i = 1; i < q.rungs.length; i += 1) {
    const prev = q.rungs[i - 1];
    const rung = q.rungs[i];
    if (!prev || !rung || rung.fromMonths <= prev.fromMonths || rung.weight <= prev.weight) throw new RangeError('Rungs must increase in months and weight');
  }
  if ((q.rungs[0]?.fromMonths ?? 0) < q.monthsPerQuarter) throw new RangeError('The first rung needs at least a quarter of streak');
  if (q.listonWeightBps < BPS) throw new RangeError('The listón cannot lower the weight');
  const league = playedLeague(params);
  if (league.slotsBps <= 0 || league.slotsBps > BPS) throw new RangeError('League slots must be between 0 and 100%');
  if (params.caps.perAccountCents > league.upToCents) throw new RangeError('The cap must keep everyone in the played league');
  const start = params.demo.scheduledStart;
  if (start !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(`${start}T00:00:00Z`)))) {
    throw new RangeError('scheduledStart must be a YYYY-MM-DD date');
  }
  if (params.badges && (!Number.isInteger(params.badges.embajadorMonths) || params.badges.embajadorMonths < 1)) {
    throw new RangeError('Embajador needs at least one complied month');
  }
  const stars = params.stars;
  if (isHabitStars(stars)) {
    if (!Number.isInteger(stars.racha.everyMonths) || stars.racha.everyMonths < 1) throw new RangeError('Racha needs a whole number of months');
    if (!Number.isInteger(stars.listonLookbackMonths) || stars.listonLookbackMonths < 1) throw new RangeError('The listón needs a lookback of at least a month');
    for (const v of [stars.mesCumplido, stars.racha.stars, stars.paciencia, stars.liston]) {
      if (!Number.isInteger(v) || v < 0) throw new RangeError('Stars must be whole and not negative');
    }
  } else {
    for (let i = 1; i < stars.constelacion.length; i += 1) {
      if ((stars.constelacion[i]?.months ?? 0) <= (stars.constelacion[i - 1]?.months ?? 0)) throw new RangeError('Constelación milestones must increase');
    }
  }
  return params;
}
