// closeMonth: closes one day-month of a cohort (SPEC.md, "Motor de liga").
// Pure and deterministic: same input (and seed) gives the same output. No I/O.
//
// Order of operations follows reference/sim_reference.py, which the golden
// tests reproduce: yield on the previous close, scripted loss, movements,
// compliance and points, pool, ranking, prizes, emblems, challenge, achievements.

import type { Params } from './params.js';
import { DEFAULT_COMPLETION_WINDOW_HOURS, EARLY_WINDOW_HOURS, getProfile, intendedFlowCents, profileCounts, roundHalfEven } from './profiles.js';
import type { ProfileId } from './profiles.js';
import { Pcg64, parseSeed } from './rng.js';
import type { Rng } from './rng.js';
import { applyLoss, applyYield, deposit, sharePrice, withdraw } from './vault.js';
import type { VaultState } from './vault.js';

const BPS = 10_000;
/** Days per simulated month used to turn "ads per day" into a monthly figure. */
const DAYS_PER_MONTH = 30;
/** Stroops per nEUR cent: 7 on-chain decimals, 2 off-chain. */
export const STROOPS_PER_CENT = 100_000n;
/** A balance within one cent of the cap counts as being at the cap. */
const CAP_TOLERANCE_CENTS = 1;
/** Float tolerance for "points at the maximum" and percentile limits, as in the reference. */
const EPSILON = 1e-9;
const TIER_EPSILON = 1e-12;

export type AchievementId = 'firstMonth' | 'streak3' | 'streak6' | 'streak12' | 'firstMaxImprovement' | 'firstTier1';

export interface ParticipantState {
  id: string;
  /** Null for real participants. */
  simProfile: ProfileId | null;
  /** Stable index of a simulated participant inside its cohort; null for real ones. */
  simIndex: number | null;
  /** Testnet account (G...) of a real participant, if it has one. */
  stellarAccount: string | null;
  /** Team accounts and similar: they take part but never receive prizes. */
  excludedFromPrizes: boolean;
  joinedDay: number;
  objectiveCents: number;
  shares: number;
  streak: number;
  /** Net savings of every active month, oldest first. */
  netHistoryCents: number[];
  bestAvg3Cents: number;
  maxSavingsCents: number;
  achievements: AchievementId[];
}

/** What a real participant did during the day (already applied to their Cuenta by the API). */
export interface DayActivity {
  depositsCents: number;
  withdrawalsCents: number;
  /** Hours since the start of the day when the day's net saving reached the objective; null if it did not. */
  completionHour: number | null;
  adsCompleted: number;
}

export interface EmblemsBySource {
  aspirant: number;
  constancy: number;
  improvement: number;
  streak: number;
  challenge: number;
  achievements: number;
}

export interface MonthResult {
  participantId: string;
  day: number;
  netCents: number;
  savingsCents: number;
  complied: boolean;
  atCap: boolean;
  completionHour: number | null;
  ptsConstancy: number;
  ptsImprovement: number;
  ptsStreak: number;
  ptsTotal: number;
  improvementRatio: number;
  /** 1-based position among eligible participants; null if not eligible. */
  rank: number | null;
  /** 1-based prize tier; null if not a winner or beyond the last tier. */
  tier: number | null;
  winner: boolean;
  prizeCents: number;
  emblems: EmblemsBySource;
  newAchievements: AchievementId[];
  challengeDone: boolean;
}

export interface PoolBreakdown {
  yieldCents: number;
  adsCents: number;
  sponsorCents: number;
  carryInCents: number;
  totalCents: number;
  distributedCents: number;
  /** Rounding remainder that passes to the next day's pool. */
  carryOutCents: number;
}

export interface MerkleLeafInput {
  index: number;
  account: string;
  amountStroops: bigint;
}

/** Supplies the random stream used for a simulated participant's draws. */
export interface RngProvider {
  forParticipant(participant: ParticipantState): Rng;
}

export interface CloseMonthInput {
  params: Params;
  cohort: { id: string; seed: string; day: number };
  vault: VaultState;
  /** Real and simulated participants of the league group, in a stable order. */
  participants: ParticipantState[];
  realActivity: Record<string, DayActivity>;
  /** Rounding remainder of the previous day's pool. */
  carryInCents?: number;
  /** Defaults to one independent stream per simulated participant, derived from the cohort seed. */
  rng?: RngProvider;
  /** Length of the completion window; 24 hours in the demo, 30 days in the reference. */
  completionWindowHours?: number;
}

export interface CloseMonthOutput {
  vault: VaultState;
  participants: ParticipantState[];
  results: MonthResult[];
  pool: PoolBreakdown;
  treasuryCents: number;
  /** Assets removed by the scripted loss (they go to the treasury on chain). */
  lossCents: number;
  merkleLeaves: MerkleLeafInput[];
}

/**
 * Simulated participants that fill a league, grouped by profile in the order of
 * PROFILES (as the reference does). `total` is the league size (SPEC: 1,000).
 */
export function createSimulatedParticipants(total: number): ParticipantState[] {
  const participants: ParticipantState[] = [];
  for (const { profile, count } of profileCounts(total)) {
    for (let i = 0; i < count; i += 1) {
      const simIndex = participants.length;
      participants.push({
        id: `sim-${simIndex}`,
        simProfile: profile.id,
        simIndex,
        stellarAccount: null,
        excludedFromPrizes: false,
        joinedDay: profile.entryMonth,
        objectiveCents: profile.objectiveCents,
        shares: 0,
        streak: 0,
        netHistoryCents: [],
        bestAvg3Cents: 0,
        maxSavingsCents: 0,
        achievements: [],
      });
    }
  }
  return participants;
}

/** One PCG64 stream per simulated participant: SeedSequence(seed, spawn_key=[day, simIndex]). */
export function perParticipantRng(seed: string, day: number): RngProvider {
  const entropy = parseSeed(seed);
  const streams = new Map<number, Rng>();
  return {
    forParticipant(participant) {
      const key = participant.simIndex ?? -1;
      if (key < 0) throw new RangeError(`Participant ${participant.id} is not simulated`);
      let stream = streams.get(key);
      if (!stream) {
        stream = new Pcg64(entropy, [day, key]);
        streams.set(key, stream);
      }
      return stream;
    },
  };
}

/** A single shared stream for every draw, as reference/sim_reference.py does. */
export function sharedRng(rng: Rng): RngProvider {
  return { forParticipant: () => rng };
}

const mean = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
const clip = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const emptyEmblems = (): EmblemsBySource => ({ aspirant: 0, constancy: 0, improvement: 0, streak: 0, challenge: 0, achievements: 0 });

interface Working {
  state: ParticipantState;
  index: number;
  active: boolean;
  netCents: number;
  withdrawalsCents: number;
  savingsCents: number;
  atCap: boolean;
  complied: boolean;
  ratio: number;
  pts: { constancy: number; improvement: number; streak: number; total: number };
  hour: number;
  emblems: EmblemsBySource;
  newAchievements: AchievementId[];
  prizeCents: number;
  rank: number | null;
  tier: number | null;
  winner: boolean;
  challengeDone: boolean;
}

export function closeMonth(input: CloseMonthInput): CloseMonthOutput {
  const { params, cohort } = input;
  const day = cohort.day;
  const rng = input.rng ?? perParticipantRng(cohort.seed, day);
  const windowHours = input.completionWindowHours ?? DEFAULT_COMPLETION_WINDOW_HOURS;
  const capCents = params.caps.perAccountCents;

  // 2. Yield on the value at the previous close (before today's movements).
  const yielded = applyYield(input.vault, params);
  let vault = yielded.vault;
  let treasuryCents = yielded.split.toTreasuryCents;

  // 3. Scripted loss.
  let lossCents = 0;
  for (const shock of params.events.shocks) {
    if (shock.type === 'vault_loss' && shock.day === day && shock.bps) {
      const lost = applyLoss(vault, shock.bps);
      vault = lost.vault;
      lossCents += lost.lossCents;
    }
  }

  const work: Working[] = input.participants.map((state, index) => ({
    state: { ...state, netHistoryCents: [...state.netHistoryCents], achievements: [...state.achievements] },
    index,
    active: state.joinedDay <= day,
    netCents: 0,
    withdrawalsCents: 0,
    savingsCents: 0,
    atCap: false,
    complied: false,
    ratio: 0,
    pts: { constancy: 0, improvement: 0, streak: 0, total: 0 },
    hour: Number.POSITIVE_INFINITY,
    emblems: emptyEmblems(),
    newAchievements: [],
    prizeCents: 0,
    rank: null,
    tier: null,
    winner: false,
    challengeDone: false,
  }));

  // 1. Movements: simulated (seeded draws, participant order) and real (from the day's activity).
  for (const w of work) {
    if (!w.active) continue;
    const s = w.state;
    if (s.simProfile !== null) {
      const want = intendedFlowCents(getProfile(s.simProfile), day, rng.forParticipant(s));
      const value = s.shares * sharePrice(vault);
      if (want > 0) {
        const amount = Math.min(want, Math.max(0, Math.floor(capCents - value)));
        const minted = deposit(vault, amount);
        vault = minted.vault;
        s.shares += minted.shares;
        w.netCents = amount;
      } else if (want < 0) {
        const amount = Math.min(-want, Math.floor(value));
        const burned = withdraw(vault, amount);
        vault = burned.vault;
        s.shares = Math.max(0, s.shares - burned.shares);
        w.netCents = -amount;
        w.withdrawalsCents = amount;
      }
    } else {
      const activity = input.realActivity[s.id];
      if (activity) {
        const minted = deposit(vault, activity.depositsCents);
        vault = minted.vault;
        s.shares += minted.shares;
        const value = s.shares * sharePrice(vault);
        const out = Math.min(activity.withdrawalsCents, Math.floor(value));
        const burned = withdraw(vault, out);
        vault = burned.vault;
        s.shares = Math.max(0, s.shares - burned.shares);
        w.netCents = activity.depositsCents - out;
        w.withdrawalsCents = out;
        w.hour = activity.completionHour ?? Number.POSITIVE_INFINITY;
      }
    }
  }

  // 5-6. Compliance and points. Ratios are computed in euros, like the reference.
  const price = sharePrice(vault);
  const sc = params.score;
  const lookback = sc.improvementLookbackMonths;
  for (const w of work) {
    if (!w.active) continue;
    const s = w.state;
    const history = s.netHistoryCents;
    w.savingsCents = s.shares * price;
    w.atCap = w.savingsCents >= capCents - CAP_TOLERANCE_CENTS;
    const recent = history.slice(-lookback);
    const recentAvgCents = recent.length > 0 ? mean(recent) : 0;
    const objectiveCents = Math.max(s.objectiveCents, (recentAvgCents * params.antiAttack.objectiveFloorOfAvgBps) / BPS);
    const net = w.netCents;
    const atCapNoWithdrawal = w.atCap && net >= 0;
    w.complied = net >= objectiveCents || atCapNoWithdrawal;

    const netE = net / 100;
    const objectiveE = objectiveCents / 100;
    let constancy = net > 0 ? sc.constancyMax * Math.min(netE / objectiveE, 1) : 0;
    if (atCapNoWithdrawal) constancy = sc.constancyMax;

    let reference: number;
    let improvementNetE = netE;
    if (params.antiAttack.improvementVsHighWater) {
      reference = s.bestAvg3Cents > 0 ? s.bestAvg3Cents / 100 : objectiveE;
      if (net > 0) improvementNetE = Math.min(net, Math.max(0, w.savingsCents - s.maxSavingsCents)) / 100;
    } else {
      const prevE = recent.map(c => c / 100);
      const prevMean = prevE.length > 0 ? mean(prevE) : 0;
      reference = prevE.length > 0 && prevMean > 0 ? prevMean : objectiveE;
    }
    const ratio = atCapNoWithdrawal && day !== s.joinedDay ? 1 : improvementNetE / reference;
    const improvement = sc.improvementMax * clip((ratio - sc.improvementZeroRatio) / (sc.improvementFullRatio - sc.improvementZeroRatio), 0, 1);

    history.push(net);
    s.streak = w.complied ? s.streak + 1 : 0;
    const streakPts = (sc.streakMax * Math.min(s.streak, sc.streakCapMonths)) / sc.streakCapMonths;
    w.ratio = ratio;
    w.pts = { constancy, improvement, streak: streakPts, total: constancy + improvement + streakPts };

    const avg3 = mean(history.slice(-lookback));
    s.bestAvg3Cents = Math.max(s.bestAvg3Cents, avg3);
    s.maxSavingsCents = Math.max(s.maxSavingsCents, w.savingsCents);
  }

  // 4. Pool: 30% of the yield + ads + sponsor + yesterday's rounding remainder.
  const activeWork = work.filter(w => w.active);
  let simAdsValue = 0;
  let realAdsCents = 0;
  for (const w of activeWork) {
    if (w.state.simProfile !== null) {
      simAdsValue += getProfile(w.state.simProfile).adsPerDay * DAYS_PER_MONTH * params.ads.realValueCentsPerView;
    } else {
      realAdsCents += (input.realActivity[w.state.id]?.adsCompleted ?? 0) * params.ads.poolCentsPerDemoAd;
    }
  }
  const simAdsToPool = Math.floor((simAdsValue * params.ads.poolShareBps) / BPS);
  treasuryCents += Math.floor(simAdsValue) - simAdsToPool;
  const adsCents = simAdsToPool + realAdsCents;
  let sponsorCents = 0;
  if (params.sponsor.enabled) {
    sponsorCents = Math.floor((params.sponsor.monthlyCents * params.sponsor.poolShareBps) / BPS);
    treasuryCents += params.sponsor.monthlyCents - sponsorCents;
  }
  const carryInCents = input.carryInCents ?? 0;
  const poolTotal = yielded.split.toPoolCents + adsCents + sponsorCents + carryInCents;

  // Completion times of simulated participants, drawn for all of them in three
  // passes (early flag, early time, late time), as the reference's vectorised draws.
  const sims = work.filter(w => w.state.simProfile !== null);
  const earlyFlags = sims.map(w => rng.forParticipant(w.state).random() < getProfile(w.state.simProfile ?? 'constant').earlyProbability);
  const earlyTimes = sims.map(w => rng.forParticipant(w.state).uniform(0, EARLY_WINDOW_HOURS));
  const lateTimes = sims.map(w => rng.forParticipant(w.state).uniform(EARLY_WINDOW_HOURS, windowHours));
  sims.forEach((w, i) => {
    w.hour = earlyFlags[i] ? (earlyTimes[i] ?? 0) : (lateTimes[i] ?? 0);
  });

  // 7-8. Eligible and ordered: points desc, earliest completion, then participant order.
  const eligible = activeWork
    .filter(w => w.complied && w.savingsCents >= params.caps.minBalanceForPrizeCents && !w.state.excludedFromPrizes)
    .sort((a, b) => b.pts.total - a.pts.total || a.hour - b.hour || a.index - b.index);
  eligible.forEach((w, i) => {
    w.rank = i + 1;
  });

  // 9-10. Winners, tiers and prizes.
  const nActive = activeWork.length;
  const slots = roundHalfEven((nActive * params.prizes.cutBps) / BPS);
  const positions = eligible.slice(0, slots);
  const weights = positions.map((_, k) => {
    const pct = (k + 1) / nActive;
    const tierIndex = params.prizes.tiers.findIndex(t => pct <= t.upToBps / BPS + TIER_EPSILON);
    return tierIndex >= 0 ? { tier: tierIndex + 1, weight: params.prizes.tiers[tierIndex]?.weight ?? 0 } : { tier: null, weight: 0 };
  });
  const weightSum = weights.reduce((sum, w) => sum + w.weight, 0);
  const positionPrize = weights.map(w => (weightSum > 0 ? (poolTotal * w.weight) / weightSum : 0));
  const equalSplit = params.antiAttack.tieBreakEqualSplit || params.prizes.tieBreak === 'equal_split';
  const winners: Working[] = [];
  if (equalSplit) {
    let start = 0;
    while (start < positions.length) {
      let end = start;
      while (end + 1 < eligible.length && eligible[end + 1]?.pts.total === eligible[start]?.pts.total) end += 1;
      let groupPrize = 0;
      for (let k = start; k <= end; k += 1) groupPrize += positionPrize[k] ?? 0;
      const share = groupPrize / (end - start + 1);
      for (let k = start; k <= end; k += 1) {
        const w = eligible[k];
        if (!w) continue;
        w.winner = true;
        w.tier = weights[k]?.tier ?? weights[start]?.tier ?? null;
        w.prizeCents = Math.floor(share);
        winners.push(w);
      }
      start = end + 1;
    }
  } else {
    positions.forEach((w, k) => {
      w.winner = true;
      w.tier = weights[k]?.tier ?? null;
      w.prizeCents = Math.floor(positionPrize[k] ?? 0);
      winners.push(w);
    });
  }
  const distributedCents = winners.reduce((sum, w) => sum + w.prizeCents, 0);

  // 11. Emblems for those who comply without a prize.
  const em = params.emblems;
  const mult = em.doubleDays.includes(day) ? 2 : 1;
  const emblemBudget = positions.length * em.perWinner * mult;
  const cap = em.capPerPersonCategoryShare * em.perWinner * mult;
  const nonWinnersEligible = eligible.filter(w => !w.winner);
  const zone = nonWinnersEligible.slice(0, Math.min(positions.length, nonWinnersEligible.length));
  if (zone.length > 0) {
    const linSum = (zone.length * (zone.length + 1)) / 2;
    zone.forEach((w, k) => {
      w.emblems.aspirant += (emblemBudget * em.split.aspirant * (zone.length - k)) / linSum;
    });
  }
  const spread = (group: Working[], budget: number, key: keyof EmblemsBySource): void => {
    if (group.length === 0) return;
    const per = Math.min(budget / group.length, cap);
    for (const w of group) w.emblems[key] += per;
  };
  const compliersWithoutPrize = activeWork.filter(w => w.complied && !w.winner);
  spread(compliersWithoutPrize, emblemBudget * em.split.constancy, 'constancy');
  spread(compliersWithoutPrize.filter(w => w.ratio >= em.improvementMinRatio), emblemBudget * em.split.improvement, 'improvement');
  spread(compliersWithoutPrize.filter(w => w.state.streak >= em.streakMinMonths), emblemBudget * em.split.streak, 'streak');

  // 12. Calendar challenge: comply without withdrawing anything that day.
  for (const w of activeWork) {
    w.challengeDone = w.complied && w.withdrawalsCents === 0;
    if (w.challengeDone) w.emblems.challenge += em.calendarChallenge;
  }

  // 13. Achievements, once each.
  const topWeight = params.prizes.tiers[0]?.weight ?? 0;
  const award = (w: Working, id: AchievementId, condition: boolean): void => {
    if (!condition || w.state.achievements.includes(id)) return;
    w.state.achievements.push(id);
    w.newAchievements.push(id);
    w.emblems.achievements += em.achievements[id];
  };
  for (const w of activeWork) {
    award(w, 'firstMonth', w.complied);
    award(w, 'streak3', w.state.streak >= 3);
    award(w, 'streak6', w.state.streak >= 6);
    award(w, 'streak12', w.state.streak >= 12);
    award(w, 'firstMaxImprovement', w.pts.improvement >= sc.improvementMax - EPSILON && day !== w.state.joinedDay);
    const k = positions.indexOf(w);
    award(w, 'firstTier1', w.winner && k >= 0 && (weights[k]?.weight ?? 0) === topWeight && topWeight > 0);
  }

  // 14. Merkle leaves: one per real winner with a testnet account.
  const merkleLeaves: MerkleLeafInput[] = [];
  for (const w of winners) {
    if (w.state.simProfile === null && w.state.stellarAccount && w.prizeCents > 0) {
      merkleLeaves.push({ index: merkleLeaves.length, account: w.state.stellarAccount, amountStroops: BigInt(w.prizeCents) * STROOPS_PER_CENT });
    }
  }

  const results: MonthResult[] = activeWork.map(w => ({
    participantId: w.state.id,
    day,
    netCents: w.netCents,
    savingsCents: w.savingsCents,
    complied: w.complied,
    atCap: w.atCap,
    completionHour: Number.isFinite(w.hour) ? w.hour : null,
    ptsConstancy: w.pts.constancy,
    ptsImprovement: w.pts.improvement,
    ptsStreak: w.pts.streak,
    ptsTotal: w.pts.total,
    improvementRatio: w.ratio,
    rank: w.rank,
    tier: w.tier,
    winner: w.winner,
    prizeCents: w.prizeCents,
    emblems: w.emblems,
    newAchievements: w.newAchievements,
    challengeDone: w.challengeDone,
  }));

  return {
    vault,
    participants: work.map(w => w.state),
    results,
    pool: {
      yieldCents: yielded.split.toPoolCents,
      adsCents,
      sponsorCents,
      carryInCents,
      totalCents: poolTotal,
      distributedCents,
      carryOutCents: poolTotal - distributedCents,
    },
    treasuryCents,
    lossCents,
    merkleLeaves,
  };
}
