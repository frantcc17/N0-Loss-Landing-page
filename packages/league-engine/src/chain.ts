// "Cadena del tope" (SPEC.md, params v2): participants whose savings reach the cap leave
// the league and join a chain of 12 that works like a rotating savings group. Each month
// the chain's pot goes to the member holding that turn. Pure helpers; closeMonth drives them.

import { isQuarterly } from './params.js';
import type { MonthlyParams, Params } from './params.js';
import type { Rng } from './rng.js';

/** Where a participant stands in the arrival order to the cap: earlier day, hour, then index. */
export interface Arrival {
  day: number;
  /** Completion hour of the day they reached the cap; Infinity sorts last. */
  hour: number;
  order: number;
}

export interface QueueEntry extends Arrival {
  participantId: string;
}

export interface ChainMember extends Arrival {
  participantId: string;
  /** 1-based month of the chain in which this member collects; null until assigned. */
  turn: number | null;
  /** True once the member withdrew and left the chain. */
  left: boolean;
  paid: boolean;
}

export interface ChainState {
  id: string;
  /** Day of the close that formed it. Month m of the chain is closed on day formedDay + m. */
  formedDay: number;
  months: number;
  members: ChainMember[];
  /** Pot carried from months whose holder did not collect. */
  carryCents: number;
  finished: boolean;
}

export interface ChainPayout {
  chainId: string;
  month: number;
  holderId: string | null;
  potCents: number;
  paidCents: number;
  /** What passes to the next month (or to the league pool after the last month). */
  carryCents: number;
  /** v2: added from the sponsor's treasury share to reach the floor (included in paidCents). */
  topUpCents: number;
}

export type ChainParams = NonNullable<MonthlyParams['chain']>;

export function chainEnabled(params: Params): params is MonthlyParams & { chain: ChainParams } {
  return !isQuarterly(params) && params.chain?.enabled === true;
}

export const byArrival = (a: Arrival, b: Arrival): number => a.day - b.day || a.hour - b.hour || a.order - b.order;

/** Months of a chain formed at the close of `day`: the configured length, cut to the days left. Null if not even the minimum fits. */
export function chainMonthsAt(params: MonthlyParams & { chain: ChainParams }, day: number): number | null {
  const months = Math.min(params.chain.months, params.demo.days - day);
  return months >= params.chain.minMonths ? months : null;
}

/**
 * Who may not join the queue: those who left a chain that has not finished yet. Those who left
 * any chain before need a deposit that day to come back (`needDeposit`).
 */
export function chainReentry(chains: readonly ChainState[]): { blocked: Set<string>; needDeposit: Set<string> } {
  const blocked = new Set<string>();
  const needDeposit = new Set<string>();
  for (const c of chains) {
    for (const m of c.members) {
      if (!m.left) continue;
      needDeposit.add(m.participantId);
      if (!c.finished) blocked.add(m.participantId);
    }
  }
  return { blocked, needDeposit };
}

/** Ids of members still in an unfinished chain. */
export function activeChainMembers(chains: readonly ChainState[]): Set<string> {
  const ids = new Set<string>();
  for (const chain of chains) {
    if (chain.finished) continue;
    for (const m of chain.members) if (!m.left) ids.add(m.participantId);
  }
  return ids;
}

/**
 * Assigns the turns of a chain on its first month. Real members pick in arrival order:
 * a valid free choice is kept; otherwise they get the latest free turn. Simulated members
 * get the remaining turns in a seeded random order.
 */
export function assignTurns(chain: ChainState, isReal: (participantId: string) => boolean, choices: Readonly<Record<string, number | undefined>>, rng: Rng): void {
  const free = new Set<number>();
  for (let t = 1; t <= chain.months; t += 1) free.add(t);
  for (const m of chain.members) if (m.turn !== null) free.delete(m.turn);
  const waiting = chain.members.filter(m => m.turn === null).sort(byArrival);
  const reals = waiting.filter(m => isReal(m.participantId));
  const unchosen: ChainMember[] = [];
  for (const m of reals) {
    const choice = choices[m.participantId];
    if (choice !== undefined && free.has(choice)) {
      m.turn = choice;
      free.delete(choice);
    } else {
      unchosen.push(m);
    }
  }
  for (const m of unchosen) {
    const latest = Math.max(...free);
    m.turn = latest;
    free.delete(latest);
  }
  // Fisher-Yates over the remaining turns, one draw per position.
  const rest = [...free].sort((a, b) => a - b);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j] as number, rest[i] as number];
  }
  waiting
    .filter(m => !isReal(m.participantId))
    .forEach((m, i) => {
      m.turn = rest[i] ?? null;
    });
}

/**
 * Splits `amount` between groups in proportion to their weights, rounding each share down.
 * Returns the shares in the same order; what rounding leaves stays with the caller.
 */
export function proportionalShares(amount: number, weights: readonly number[], totalWeight: number): number[] {
  if (amount <= 0 || totalWeight <= 0) return weights.map(() => 0);
  return weights.map(w => Math.floor((amount * w) / totalWeight));
}
