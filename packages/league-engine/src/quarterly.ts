// closeQuarterMonth: closes one day-month of a v3 cohort (SPEC.md, "Modelo trimestral").
// Pure and deterministic, like closeMonth. Every month counts for the streak and the stars;
// the pool builds up for the whole quarter and is shared at its last close:
//
// 1. Yield on the previous close, scripted loss and the day's movements, as in v1/v2.
// 2. Compliance: the month's new saving (deposits that do not just return money withdrawn
//    before, minus withdrawals) reaches the objective, or the savings are at the cap and
//    nothing was withdrawn.
// 3. Streak: +1 if complied; a failed month drops it to the start of the rung below.
// 4. Stars of the month: Punto de partida, Constelación, Regreso and Fundador.
// 5. On the quarter's last month: aspirants (all its months complied, a full rung of streak and
//    the minimum balance), slots per rung division, order by turn, prizes by rung weight,
//    extra slots bought by the sponsor, Órbita for whoever complied without a prize, Listón.

import type {
  AchievementId,
  CloseMonthInput,
  CloseMonthOutput,
  EmblemsBySource,
  MerkleLeafInput,
  MonthResult,
  ParticipantState,
} from './close-month.js';
import { perParticipantRng, STROOPS_PER_CENT } from './close-month.js';
import { isHabitStars, playedLeague } from './params.js';
import type { HabitStars, QuarterlyParams, Rung, StarsV3 } from './params.js';
import { getProfile, intendedFlowCents, roundHalfEven } from './profiles.js';
import { applyLoss, applyYield, deposit, sharePrice, withdraw } from './vault.js';

const BPS = 10_000;
/** Days per simulated month used to turn "ads per day" into a monthly figure (as in v1/v2). */
const DAYS_PER_MONTH = 30;
/** A balance within one cent of the cap counts as being at the cap. */
const CAP_TOLERANCE_CENTS = 1;

/** What a participant carries from one close to the next under v3. */
export interface QuarterState {
  /** Quarter closes since the last prize (or since joining): the turn inside a rung. */
  quartersWithoutPrize: number;
  /** Money withdrawn and not yet put back: deposits repay it first and do not count as new saving. */
  recycledCents: number;
  /** Months complied in the current quarter. */
  compliedMonths: number;
  /** Months of the current quarter that earn Órbita (complied; at the cap, only with an action). */
  orbitaMonths: number;
  /** Lowest objective in force during the current quarter. */
  minObjectiveCents: number | null;
  /** Objective at the last quarter close: the listón is measured against it. */
  baseObjectiveCents: number | null;
  /** Day of the last Regreso stars. */
  lastRegresoDay: number | null;
  prizesWon: number;
  /** v4: objective of each closed month, newest last, as many as the listón looks back. */
  objectiveHistoryCents?: number[];
}

/** Stars by source: the v3 sources or, with habit stars (v4), Mes cumplido, Racha, Paciencia and Listón. */
export type StarKey = 'orbita' | 'puntoPartida' | 'constelacion' | 'liston' | 'regreso' | 'fundador' | 'mesCumplido' | 'racha' | 'paciencia';
export type StarsBySource = Partial<Record<StarKey, number>>;

/** A participant's quarter on this close. */
export interface QuarterResult {
  /** 1-based quarter of the challenge. */
  quarter: number;
  /** 1-based month inside the quarter. */
  month: number;
  /** Today closes the quarter: aspirants, prizes and Órbita are decided. */
  close: boolean;
  /** Rung of the streak after today's close: 0 (none) to the number of rungs. */
  rung: number;
  compliedMonths: number;
  /** New saving that counted for the objective today. */
  countedCents: number;
  /** Money withdrawn earlier still to be put back after today. */
  recycledCents: number;
  /** Months of the quarter that earn Órbita so far (paid at the close unless there is a prize). */
  orbitaMonths: number;
  aspirant: boolean;
  liston: boolean;
  /** Turn inside the rung: quarter closes without a prize, before today's result. */
  quartersWithoutPrize: number;
  /** Prize weight (rung weight, times the listón multiplier); 0 if not an aspirant. */
  weight: number;
  /** 1-based place in the rung's order; null if not an aspirant. */
  orderInRung: number | null;
}

export interface QuarterDivision {
  rung: number;
  aspirants: number;
  slots: number;
}

/** The quarter's pool on this close. */
export interface QuarterPool {
  quarter: number;
  close: boolean;
  aspirants: number;
  /** Slots of the league (its share of active participants), before the sponsor. */
  baseSlots: number;
  /** Slots the sponsor's money bought at the average prize. */
  extraSlots: number;
  winners: number;
  /** Sponsor money of the quarter (its pool share), which buys the extra slots. */
  sponsorQuarterCents: number;
  /** Average prize of the base slots, the price of an extra slot. */
  averagePrizeCents: number;
  divisions: QuarterDivision[];
}

/** Zero for every source of the scheme: v3's six by default, v4's four with habit stars. */
export const emptyStars = (scheme: StarsV3 | HabitStars | null = null): StarsBySource => (scheme && isHabitStars(scheme)
  ? { mesCumplido: 0, racha: 0, paciencia: 0, liston: 0 }
  : { orbita: 0, puntoPartida: 0, constelacion: 0, liston: 0, regreso: 0, fundador: 0 });
export const totalStars = (stars: StarsBySource): number => Object.values(stars).reduce((sum: number, v) => sum + (v ?? 0), 0);
const addStars = (stars: StarsBySource, key: StarKey, amount: number): void => {
  stars[key] = (stars[key] ?? 0) + amount;
};

export function emptyQuarterState(): QuarterState {
  return { quartersWithoutPrize: 0, recycledCents: 0, compliedMonths: 0, orbitaMonths: 0, minObjectiveCents: null, baseObjectiveCents: null, lastRegresoDay: null, prizesWon: 0 };
}

const emptyEmblems = (): EmblemsBySource => ({ aspirant: 0, constancy: 0, improvement: 0, streak: 0, challenge: 0, achievements: 0, comeback: 0 });

/** Rung of a streak: 0 below the first rung, then 1, 2... */
export function rungOf(streak: number, rungs: readonly Rung[]): number {
  let rung = 0;
  rungs.forEach((r, i) => {
    if (streak >= r.fromMonths) rung = i + 1;
  });
  return rung;
}

/** Streak after a failed month: the start of the rung below the current one (12 → 9, 7 → 3, 4 → 0). */
export function streakAfterFailure(streak: number, rungs: readonly Rung[]): number {
  const rung = rungOf(streak, rungs);
  return rung >= 2 ? (rungs[rung - 2]?.fromMonths ?? 0) : 0;
}

/**
 * Splits `total` slots among the rungs in proportion to their aspirants (largest remainder;
 * ties go to the higher rung). Never gives a rung more slots than aspirants.
 */
export function divideSlots(total: number, aspirantsByRung: readonly number[]): number[] {
  const sum = aspirantsByRung.reduce((a, b) => a + b, 0);
  const slots = aspirantsByRung.map(() => 0);
  if (sum === 0 || total <= 0) return slots;
  const capped = Math.min(total, sum);
  const exact = aspirantsByRung.map(n => (capped * n) / sum);
  exact.forEach((x, i) => {
    slots[i] = Math.min(aspirantsByRung[i] ?? 0, Math.floor(x + 1e-9));
  });
  let missing = capped - slots.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, rest: x - Math.floor(x + 1e-9) })).sort((a, b) => b.rest - a.rest || b.i - a.i);
  while (missing > 0) {
    let moved = false;
    for (const { i } of order) {
      if (missing <= 0) break;
      if ((slots[i] ?? 0) < (aspirantsByRung[i] ?? 0)) {
        slots[i] = (slots[i] ?? 0) + 1;
        missing -= 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return slots;
}

interface Working {
  state: ParticipantState;
  q: QuarterState;
  index: number;
  active: boolean;
  depositsCents: number;
  withdrawalsCents: number;
  netCents: number;
  countedCents: number;
  savingsCents: number;
  atCap: boolean;
  complied: boolean;
  hour: number;
  stars: StarsBySource;
  newAchievements: AchievementId[];
  aspirant: boolean;
  liston: boolean;
  weight: number;
  orderInRung: number | null;
  rank: number | null;
  turnBefore: number;
  winner: boolean;
  prizeCents: number;
  orbitaMonths: number;
}

export function closeQuarterMonth(input: CloseMonthInput & { params: QuarterlyParams }): CloseMonthOutput {
  const { params, cohort } = input;
  const day = cohort.day;
  const rng = input.rng ?? perParticipantRng(cohort.seed, day);
  const qp = params.quarterly;
  const stars = params.stars;
  const capCents = params.caps.perAccountCents;
  const monthInQuarter = ((day - 1) % qp.monthsPerQuarter) + 1;
  const quarter = Math.floor((day - 1) / qp.monthsPerQuarter) + 1;
  const quarterClose = monthInQuarter === qp.monthsPerQuarter;

  // 1. Yield on the value at the previous close, then the scripted loss.
  const yielded = applyYield(input.vault, params);
  let vault = yielded.vault;
  let treasuryCents = yielded.split.toTreasuryCents;
  let lossCents = 0;
  for (const shock of params.events.shocks) {
    if (shock.type === 'vault_loss' && shock.day === day && shock.bps) {
      const lost = applyLoss(vault, shock.bps);
      vault = lost.vault;
      lossCents += lost.lossCents;
    }
  }

  const work: Working[] = input.participants.map((state, index) => {
    const copy: ParticipantState = {
      ...state,
      netHistoryCents: [...state.netHistoryCents],
      achievements: [...state.achievements],
      compliedHistory: [...(state.compliedHistory ?? [])],
    };
    const q = { ...(state.quarter ?? emptyQuarterState()) };
    copy.quarter = q;
    return {
      state: copy, q, index, active: state.joinedDay <= day,
      depositsCents: 0, withdrawalsCents: 0, netCents: 0, countedCents: 0, savingsCents: 0, atCap: false, complied: false,
      hour: Number.POSITIVE_INFINITY, stars: emptyStars(params.stars), newAchievements: [], aspirant: false, liston: false, weight: 0,
      orderInRung: null, rank: null, turnBefore: q.quartersWithoutPrize, winner: false, prizeCents: 0, orbitaMonths: 0,
    };
  });

  // Movements: simulated (seeded draws, participant order) and real (the day's activity).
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
        w.depositsCents = amount;
      } else if (want < 0) {
        const amount = Math.min(-want, Math.floor(value));
        const burned = withdraw(vault, amount);
        vault = burned.vault;
        s.shares = Math.max(0, s.shares - burned.shares);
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
        w.depositsCents = activity.depositsCents;
        w.withdrawalsCents = out;
        w.hour = activity.completionHour ?? Number.POSITIVE_INFINITY;
      }
    }
    w.netCents = w.depositsCents - w.withdrawalsCents;
  }

  // 2-4. Compliance, streak and the month's stars.
  const price = sharePrice(vault);
  const rungs = qp.rungs;
  // An achievement is earned once; with v3 stars it brings stars of its source, with v4 none
  // (Fundador becomes a badge and the streak pays Racha every few months instead).
  const award = (w: Working, id: AchievementId, amount: number, key: StarKey | null): void => {
    if (w.state.achievements.includes(id)) return;
    w.state.achievements.push(id);
    w.newAchievements.push(id);
    if (key) addStars(w.stars, key, amount);
  };
  const habit = isHabitStars(stars) ? stars : null;
  const v3stars = isHabitStars(stars) ? null : stars;
  const milestones: [AchievementId, number, number][] = v3stars
    ? v3stars.constelacion.map((c, i) => [(['streak3', 'streak6', 'streak12'][i] ?? `streak${c.months}`) as AchievementId, c.months, c.stars])
    : [['streak3', 3, 0], ['streak6', 6, 0], ['streak12', 12, 0]];
  for (const w of work) {
    if (!w.active) continue;
    const s = w.state;
    const q = w.q;
    w.savingsCents = s.shares * price;
    w.atCap = w.savingsCents >= capCents - CAP_TOLERANCE_CENTS;
    // Money returned after a withdrawal is not new saving: deposits repay it first.
    const repaid = Math.min(w.depositsCents, q.recycledCents);
    w.countedCents = w.depositsCents - repaid - w.withdrawalsCents;
    q.recycledCents = q.recycledCents - repaid + w.withdrawalsCents;
    const atCapKept = w.atCap && w.withdrawalsCents === 0 && w.netCents >= 0;
    w.complied = w.countedCents >= s.objectiveCents || atCapKept;
    // At the cap, Órbita needs an action that month: collecting the payroll or saving.
    const acted = s.simProfile !== null || w.depositsCents > 0 || input.realActivity[s.id]?.payrollCollected === true;
    const orbita = w.complied && (!w.atCap || acted);

    const history = s.compliedHistory ?? [];
    const failedBefore = history.length > 0 && history[history.length - 1] === false;
    s.streak = w.complied ? s.streak + 1 : streakAfterFailure(s.streak, rungs);
    s.compliedHistory = [...history, w.complied];
    s.netHistoryCents.push(w.netCents);
    s.maxSavingsCents = Math.max(s.maxSavingsCents, w.savingsCents);

    q.compliedMonths += w.complied ? 1 : 0;
    q.orbitaMonths += orbita ? 1 : 0;
    q.minObjectiveCents = q.minObjectiveCents === null ? s.objectiveCents : Math.min(q.minObjectiveCents, s.objectiveCents);

    if (habit) {
      // v4: the objective of each month, for the listón's lookback.
      q.objectiveHistoryCents = [...(q.objectiveHistoryCents ?? []), s.objectiveCents].slice(-(habit.listonLookbackMonths + qp.monthsPerQuarter));
    }
    if (w.complied) {
      if (habit) {
        award(w, 'firstMonth', 0, null);
        for (const [id, months] of milestones) if (s.streak >= months) award(w, id, 0, null);
        if (s.simProfile === null) award(w, 'founder', 0, null);
        // Mes cumplido: one month, one payment (at the cap, with an action that month, as Órbita).
        if (orbita) addStars(w.stars, 'mesCumplido', habit.mesCumplido);
        if (s.streak % habit.racha.everyMonths === 0) addStars(w.stars, 'racha', habit.racha.stars);
      } else if (v3stars) {
        award(w, 'firstMonth', v3stars.puntoPartida, 'puntoPartida');
        for (const [id, months, amount] of milestones) if (s.streak >= months) award(w, id, amount, 'constelacion');
        if (s.simProfile === null) award(w, 'founder', v3stars.fundador, 'fundador');
        if (failedBefore && (q.lastRegresoDay === null || day - q.lastRegresoDay >= v3stars.regresoEveryMonths)) {
          q.lastRegresoDay = day;
          addStars(w.stars, 'regreso', v3stars.regreso);
        }
      }
    }
  }

  // Pool of the month: the pool share of the yield, ads and sponsor, plus what the quarter carries.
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

  // 5. Quarter close.
  const league = playedLeague(params);
  const winners: Working[] = [];
  let distributedCents = 0;
  const quarterPool: QuarterPool = {
    quarter, close: quarterClose, aspirants: 0, baseSlots: 0, extraSlots: 0, winners: 0,
    sponsorQuarterCents: 0, averagePrizeCents: 0, divisions: [],
  };
  if (quarterClose) {
    for (const w of activeWork) {
      const q = w.q;
      // The listón: v3 against the objective at the last quarter close; v4 against the highest
      // objective of the months before this quarter within the lookback, so lowering and raising
      // it again earns nothing.
      const before = habit ? (q.objectiveHistoryCents ?? []).slice(0, -qp.monthsPerQuarter).slice(-habit.listonLookbackMonths) : [];
      const base = habit ? (before.length > 0 ? Math.max(...before) : null) : q.baseObjectiveCents;
      w.liston = q.compliedMonths === qp.monthsPerQuarter && base !== null && q.minObjectiveCents !== null
        && q.minObjectiveCents * BPS >= base * (BPS + qp.listonRaiseBps);
      w.aspirant = q.compliedMonths === qp.monthsPerQuarter && rungOf(w.state.streak, rungs) >= 1
        && w.savingsCents >= params.caps.minBalanceForPrizeCents && !w.state.excludedFromPrizes;
    }
    const aspirants = activeWork.filter(w => w.aspirant);
    const byRung = rungs.map((_, i) => aspirants.filter(w => rungOf(w.state.streak, rungs) === i + 1));
    // Inside a rung: who has waited more quarters for a prize, then (v4) a real participant before a
    // simulated one, then who joined earlier, then the stable order.
    const realFirst = qp.realFirstOnTies === true;
    const simRank = (w: Working): number => (realFirst && w.state.simProfile !== null ? 1 : 0);
    for (const group of byRung) {
      group.sort((a, b) => b.q.quartersWithoutPrize - a.q.quartersWithoutPrize || simRank(a) - simRank(b) || a.state.joinedDay - b.state.joinedDay || a.index - b.index);
      group.forEach((w, k) => {
        w.orderInRung = k + 1;
      });
    }
    // Overall order for the tables: higher rung first, then the order inside the rung.
    [...byRung].reverse().flat().forEach((w, k) => {
      w.rank = k + 1;
    });
    for (const w of aspirants) {
      const rung = rungs[rungOf(w.state.streak, rungs) - 1];
      w.weight = ((rung?.weight ?? 0) * (w.liston ? qp.listonWeightBps : BPS)) / BPS;
    }

    const baseSlots = roundHalfEven((activeWork.length * league.slotsBps) / BPS);
    const baseWinners = Math.min(baseSlots, aspirants.length);
    const sponsorQuarter = qp.sponsorBuysSlots ? Math.min(poolTotal, sponsorCents * qp.monthsPerQuarter) : 0;
    const basePool = poolTotal - sponsorQuarter;
    const average = baseWinners > 0 ? basePool / baseWinners : 0;
    const extraSlots = average > 0 ? Math.floor(sponsorQuarter / average) : 0;
    const totalWinners = Math.min(aspirants.length, baseWinners + extraSlots);
    const extraUsed = totalWinners - baseWinners;
    // The sponsor's money pays the extra slots it fills; unfilled slots' money waits for the next quarter.
    const poolUsed = baseWinners === 0 ? 0 : extraUsed === extraSlots ? poolTotal : basePool + Math.floor(extraUsed * average);

    const slots = divideSlots(totalWinners, byRung.map(g => g.length));
    byRung.forEach((group, i) => {
      for (const w of group.slice(0, slots[i] ?? 0)) winners.push(w);
    });
    const weightSum = winners.reduce((sum, w) => sum + w.weight, 0);
    for (const w of winners) {
      w.winner = true;
      w.prizeCents = weightSum > 0 ? Math.floor((poolUsed * w.weight) / weightSum) : 0;
    }
    distributedCents = winners.reduce((sum, w) => sum + w.prizeCents, 0);

    // Turns, Órbita, Listón, and a new quarter.
    for (const w of activeWork) {
      const q = w.q;
      if (w.winner) {
        q.quartersWithoutPrize = 0;
        q.prizesWon += 1;
      } else {
        q.quartersWithoutPrize += 1;
        if (v3stars) addStars(w.stars, 'orbita', q.orbitaMonths * v3stars.orbita);
        // v4: Paciencia for an aspirant who did everything and got no slot.
        if (habit && w.aspirant) addStars(w.stars, 'paciencia', habit.paciencia);
      }
      if (w.liston) addStars(w.stars, 'liston', stars.liston);
      w.orbitaMonths = q.orbitaMonths;
      q.compliedMonths = 0;
      q.orbitaMonths = 0;
      q.minObjectiveCents = null;
      q.baseObjectiveCents = w.state.objectiveCents;
    }

    Object.assign(quarterPool, {
      aspirants: aspirants.length, baseSlots, extraSlots: extraUsed, winners: winners.length,
      sponsorQuarterCents: sponsorQuarter, averagePrizeCents: Math.floor(average),
      divisions: byRung.map((g, i) => ({ rung: i + 1, aspirants: g.length, slots: slots[i] ?? 0 })),
    });
  } else {
    for (const w of activeWork) w.orbitaMonths = w.q.orbitaMonths;
  }

  // Merkle leaves: one per real winner with a testnet account, only on quarter closes.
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
    ptsConstancy: 0,
    ptsImprovement: 0,
    ptsStreak: 0,
    ptsTotal: 0,
    improvementRatio: 0,
    rank: w.rank,
    tier: null,
    winner: w.winner,
    prizeCents: w.prizeCents,
    emblems: emptyEmblems(),
    newAchievements: w.newAchievements,
    challengeDone: false,
    inLeague: true,
    maintenance: false,
    queued: false,
    chain: null,
    quarter: {
      quarter,
      month: monthInQuarter,
      close: quarterClose,
      rung: rungOf(w.state.streak, rungs),
      compliedMonths: quarterClose ? (w.state.compliedHistory ?? []).slice(-qp.monthsPerQuarter).filter(Boolean).length : w.q.compliedMonths,
      countedCents: w.countedCents,
      recycledCents: w.q.recycledCents,
      orbitaMonths: w.orbitaMonths,
      aspirant: w.aspirant,
      liston: w.liston,
      quartersWithoutPrize: w.turnBefore,
      weight: w.weight,
      orderInRung: w.orderInRung,
    },
    stars: w.stars,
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
      chainsCents: 0,
      chainLeftoverCents: 0,
      quarter: quarterPool,
    },
    treasuryCents,
    lossCents,
    merkleLeaves,
    chains: [],
    chainQueue: [],
    chainPayouts: [],
  };
}
