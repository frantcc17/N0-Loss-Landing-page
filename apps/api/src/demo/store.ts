// Data access for the demo and the construction of the league engine input.
// Used by the API (state, provisional ranking) and by the keeper (nightly close),
// so the provisional ranking and the real close come from the same computation.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pcg64, createSimulatedParticipants, paramsForCohort, parseSeed, sharePrice } from '@n0loss/league-engine';
import type {
  ChainState, CloseControlMonthInput, CloseMonthInput, DayActivity, Params, ParticipantState, ProfileId, QuarterState, QueueEntry, VaultState,
} from '@n0loss/league-engine';
import type { Db, Row } from './db.js';
import { loadParams } from './params.js';
import { addDays, hoursSince, localMidnight } from './time.js';

export type Group = 'league' | 'control';

export interface Cohort {
  id: string;
  seq: number;
  startDate: string;
  paramsVersion: string;
  seed: string;
  currentDay: number;
  closed: boolean;
  /** Anti-attack experiment variant (params v2: even cohorts with the fixes). */
  antiAttack: boolean;
}

export interface DemoProfile {
  userId: number;
  group: Group;
  cohortId: string;
  objectiveCents: number;
  objectiveNextCents: number | null;
  consentMetrics: boolean;
  participantId: string;
  alias: string;
  stellarAccount: string | null;
  /** Team accounts (ADMIN_EMAILS, TEAM_EMAILS) never aspire to prizes. */
  excludedFromPrizes: boolean;
  leagueFromDay: number | null;
  /** Asked for the emails of the reto. */
  emailUpdates: boolean;
}

export interface ParticipantMeta {
  alias: string;
  userId: number | null;
  simulated: boolean;
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const COHORT_COLUMNS = 'id, seq, start_date::text as start_date, params_version, seed, current_day, closed, anti_attack';

function toCohort(r: Row): Cohort {
  return {
    id: String(r.id), seq: num(r.seq), startDate: String(r.start_date), paramsVersion: String(r.params_version),
    seed: String(r.seed), currentDay: num(r.current_day), closed: Boolean(r.closed), antiAttack: Boolean(r.anti_attack),
  };
}

/** The parameters a cohort plays with: its version, with the anti-attack variant of its number. */
export function cohortParams(cohort: Pick<Cohort, 'paramsVersion' | 'seq'>): Params {
  return paramsForCohort(loadParams(cohort.paramsVersion), cohort.seq).params;
}

/** A stable UUID for a simulated participant created by a close (same cohort and index, same id). */
export function simulatedUuid(seed: string, simIndex: number): string {
  const h = createHash('sha256').update(`${seed}:sim:${simIndex}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Alias of a simulated participant created by a close, drawn from the cohort seed. */
export function simulatedAlias(seed: string, simIndex: number): string {
  return aliasFromNumber(Math.floor(new Pcg64(parseSeed(seed), [2, simIndex]).random() * 2 ** 32));
}

/** A new cohort seed: a random 128-bit non-negative integer as a decimal string. */
export function newSeed(): string {
  return BigInt(`0x${randomBytes(16).toString('hex')}`).toString(10);
}

/** Alias shown in the league; real and simulated participants look the same. */
export function aliasFromNumber(n: number): string {
  return `Ahorrador/a-${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export async function getOrCreateCohort(db: Db, startDate: string, paramsVersion: string, seed: () => string = newSeed): Promise<Cohort> {
  await db.query('insert into cohorts (start_date, params_version, seed) values ($1, $2, $3) on conflict (start_date) do nothing', [startDate, paramsVersion, seed()]);
  const rows = await db.query(`select ${COHORT_COLUMNS} from cohorts where start_date = $1`, [startDate]);
  const row = rows[0];
  if (!row) throw new Error(`Cohort for ${startDate} not found`);
  const cohort = toCohort(row);
  // The experiment variant follows from the version and the cohort number; store it for the panel.
  const antiAttack = paramsForCohort(loadParams(cohort.paramsVersion), cohort.seq).antiAttack;
  if (antiAttack !== cohort.antiAttack) {
    await db.query('update cohorts set anti_attack = $2 where id = $1', [cohort.id, antiAttack]);
    cohort.antiAttack = antiAttack;
  }
  return cohort;
}

export async function getCohort(db: Db, id: string): Promise<Cohort | null> {
  const rows = await db.query(`select ${COHORT_COLUMNS} from cohorts where id = $1`, [id]);
  return rows[0] ? toCohort(rows[0]) : null;
}

export async function getCohortBySeq(db: Db, seq: number): Promise<Cohort | null> {
  const rows = await db.query(`select ${COHORT_COLUMNS} from cohorts where seq = $1`, [seq]);
  return rows[0] ? toCohort(rows[0]) : null;
}

export async function openCohorts(db: Db): Promise<Cohort[]> {
  return (await db.query(`select ${COHORT_COLUMNS} from cohorts where not closed order by seq`)).map(toCohort);
}

export async function getDemoProfile(db: Db, userId: number): Promise<DemoProfile | null> {
  const rows = await db.query(
    `select d.user_id, d.experiment_group, d.cohort_id, d.objective_cents, d.objective_next_cents, d.consent_metrics,
            d.stellar_account, p.id as participant_id, p.alias, p.excluded_from_prizes, p.league_from_day, d.email_updates
       from demo_profiles d join participants p on p.cohort_id = d.cohort_id and p.user_id = d.user_id
      where d.user_id = $1`,
    [userId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    userId: num(r.user_id), group: r.experiment_group === 'control' ? 'control' : 'league', cohortId: String(r.cohort_id),
    objectiveCents: num(r.objective_cents), objectiveNextCents: r.objective_next_cents === null ? null : num(r.objective_next_cents),
    consentMetrics: Boolean(r.consent_metrics), participantId: String(r.participant_id), alias: String(r.alias),
    stellarAccount: r.stellar_account === null ? null : String(r.stellar_account),
    excludedFromPrizes: Boolean(r.excluded_from_prizes),
    leagueFromDay: r.league_from_day === null || r.league_from_day === undefined ? null : num(r.league_from_day),
    emailUpdates: Boolean(r.email_updates),
  };
}

/** Is the cohort's current day being closed right now? (SPEC: routes answer 409.) */
export async function isClosing(db: Db, cohort: Cohort): Promise<boolean> {
  const rows = await db.query("select 1 from close_runs where cohort_id = $1 and day = $2 and status = 'running'", [cohort.id, cohort.currentDay]);
  return rows.length > 0;
}

export function dayStart(cohort: Cohort, day: number, params: Params): Date {
  return localMidnight(addDays(cohort.startDate, day - 1), params.demo.timezone);
}

/** Vault state at the close of `day` (the empty vault before the first close). */
export async function vaultAt(db: Db, cohortId: string, group: Group, day: number): Promise<VaultState> {
  const rows = await db.query(
    `select assets_cents, total_shares, high_water_price, loss_mode from cohort_vault_state
      where cohort_id = $1 and group_name = $2 and day <= $3 order by day desc limit 1`,
    [cohortId, group, day],
  );
  const r = rows[0];
  if (!r) return { assetsCents: 0, shares: 0, highWaterPrice: 1, lossMode: false };
  return { assetsCents: num(r.assets_cents), shares: num(r.total_shares), highWaterPrice: num(r.high_water_price), lossMode: Boolean(r.loss_mode) };
}

interface ParticipantRow extends ParticipantState {
  alias: string;
  userId: number | null;
}

function toParticipant(r: Row, stellarAccount: string | null): ParticipantRow {
  return {
    id: String(r.id),
    simProfile: r.sim_profile === null ? null : (String(r.sim_profile) as ProfileId),
    simIndex: r.sim_index === null ? null : num(r.sim_index),
    stellarAccount,
    excludedFromPrizes: Boolean(r.excluded_from_prizes),
    joinedDay: num(r.joined_day),
    objectiveCents: num(r.objective_cents),
    shares: num(r.shares),
    streak: num(r.streak),
    netHistoryCents: (r.net_history_cents as unknown[] | null ?? []).map(num),
    bestAvg3Cents: num(r.best_avg3_cents),
    maxSavingsCents: num(r.max_savings_cents),
    achievements: (r.achievements as string[] | null ?? []) as ParticipantState['achievements'],
    compliedHistory: (r.complied_history as boolean[] | null | undefined ?? []).map(Boolean),
    streakGraceQuarter: r.streak_grace_quarter === null || r.streak_grace_quarter === undefined ? null : num(r.streak_grace_quarter),
    comebackQuarter: r.comeback_quarter === null || r.comeback_quarter === undefined ? null : num(r.comeback_quarter),
    ...(r.quarter_state ? { quarter: r.quarter_state as QuarterState } : {}),
    alias: String(r.alias),
    userId: r.user_id === null ? null : num(r.user_id),
  };
}

/** Participants of a group in engine order: simulated by index, then real by user. */
export async function loadParticipants(db: Db, cohortId: string, group: Group): Promise<ParticipantRow[]> {
  const rows = await db.query(
    `select p.*, d.stellar_account from participants p left join demo_profiles d on d.user_id = p.user_id and d.cohort_id = p.cohort_id
      where p.cohort_id = $1 and p.group_name = $2 order by p.sim_index nulls last, p.user_id nulls last, p.id`,
    [cohortId, group],
  );
  return rows.map(r => toParticipant(r, r.stellar_account === null || r.stellar_account === undefined ? null : String(r.stellar_account)));
}

/** Simulated participants that fill a league up to its size, with deterministic aliases. */
export function simulatedFill(cohort: Cohort, params: Params, realCount: number): ParticipantRow[] {
  const count = Math.max(0, params.demo.participantsPerLeague - realCount);
  const aliasRng = new Pcg64(parseSeed(cohort.seed), [0]);
  return createSimulatedParticipants(count).map(p => ({
    ...p,
    id: randomUUID(),
    alias: aliasFromNumber(Math.floor(aliasRng.random() * 2 ** 32)),
    userId: null,
  }));
}

/** What each real participant did on `day`, from the movements and ad views. */
export async function dayActivity(db: Db, cohort: Cohort, group: Group, day: number, params: Params): Promise<Record<string, DayActivity>> {
  const start = dayStart(cohort, day, params);
  const moves = await db.query(
    `select m.participant_id, m.kind, m.cents, m.occurred_at, p.objective_cents
       from movements m join participants p on p.id = m.participant_id
      where p.cohort_id = $1 and p.group_name = $2 and m.day = $3 and m.kind in ('deposit','withdrawal','payroll')
      order by m.occurred_at, m.id`,
    [cohort.id, group, day],
  );
  const activity: Record<string, DayActivity> = {};
  const blank = (): DayActivity => ({ depositsCents: 0, withdrawalsCents: 0, completionHour: null, adsCompleted: 0, payrollCollected: false });
  const net = new Map<string, number>();
  for (const m of moves) {
    const id = String(m.participant_id);
    const a = activity[id] ?? blank();
    activity[id] = a;
    if (m.kind === 'payroll') {
      a.payrollCollected = true;
      continue;
    }
    const cents = num(m.cents);
    if (m.kind === 'deposit') a.depositsCents += cents;
    else a.withdrawalsCents += cents;
    const running = (net.get(id) ?? 0) + (m.kind === 'deposit' ? cents : -cents);
    net.set(id, running);
    // First time the day's net saving reaches the objective (SPEC: kept for the tie-break).
    if (a.completionHour === null && running >= num(m.objective_cents)) {
      a.completionHour = hoursSince(start, new Date(String(m.occurred_at)));
    }
  }
  const ads = await db.query(
    `select a.participant_id, count(*)::int as n from ad_views a join participants p on p.id = a.participant_id
      where p.cohort_id = $1 and p.group_name = $2 and a.day = $3 and a.completed group by a.participant_id`,
    [cohort.id, group, day],
  );
  for (const r of ads) {
    const id = String(r.participant_id);
    const a = activity[id] ?? blank();
    a.adsCompleted = num(r.n);
    activity[id] = a;
  }
  return activity;
}

/** Chains and queue after the close of `day` (none before the first close). Hours saved as null are Infinity. */
export async function chainStateAt(db: Db, cohortId: string, day: number): Promise<{ chains: ChainState[]; queue: QueueEntry[] }> {
  const rows = await db.query('select chains, queue from cohort_chain_state where cohort_id = $1 and day <= $2 order by day desc limit 1', [cohortId, day]);
  const r = rows[0];
  if (!r) return { chains: [], queue: [] };
  const hour = (h: unknown): number => (h === null || h === undefined ? Number.POSITIVE_INFINITY : Number(h));
  const chains = (r.chains as ChainState[]).map(c => ({ ...c, members: c.members.map(m => ({ ...m, hour: hour(m.hour) })) }));
  const queue = (r.queue as QueueEntry[]).map(q => ({ ...q, hour: hour(q.hour) }));
  return { chains, queue };
}

export interface CloseInputs {
  params: Params;
  league: CloseMonthInput;
  control: CloseControlMonthInput;
  meta: Map<string, ParticipantMeta>;
  /** Simulated participants created by this close (only the first close of a cohort). */
  newSimulated: ParticipantRow[];
}

/** Everything the engine needs to close `day` of a cohort. Pure reads: safe for previews. */
export async function buildCloseInputs(db: Db, cohort: Cohort, day: number): Promise<CloseInputs> {
  const params = cohortParams(cohort);
  let league = await loadParticipants(db, cohort.id, 'league');
  const control = await loadParticipants(db, cohort.id, 'control');
  let newSimulated: ParticipantRow[] = [];
  if (!league.some(p => p.simProfile !== null)) {
    newSimulated = simulatedFill(cohort, params, league.length);
    league = [...newSimulated, ...league];
  }
  const meta = new Map<string, ParticipantMeta>();
  for (const p of [...league, ...control]) meta.set(p.id, { alias: p.alias, userId: p.userId, simulated: p.simProfile !== null });
  const carry = await db.query("select carry_out_cents from pools where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, day - 1]);
  const { chains, queue } = await chainStateAt(db, cohort.id, day - 1);
  const realActivity = await dayActivity(db, cohort, 'league', day, params);
  // Turns chosen in chains whose first month is today.
  const starting = chains.filter(c => !c.finished && c.formedDay === day - 1).map(c => c.id);
  if (starting.length > 0) {
    const choices = await db.query('select participant_id, turn from chain_turn_choices where chain_id = any($1::text[])', [starting]);
    for (const c of choices) {
      const id = String(c.participant_id);
      const a = realActivity[id] ?? { depositsCents: 0, withdrawalsCents: 0, completionHour: null, adsCompleted: 0, payrollCollected: false };
      a.chainTurnChoice = num(c.turn);
      realActivity[id] = a;
    }
  }
  const strip = (p: ParticipantRow): ParticipantState => {
    const state: Partial<ParticipantRow> = { ...p };
    delete state.alias;
    delete state.userId;
    return state as ParticipantState;
  };
  return {
    params,
    league: {
      params,
      cohort: { id: cohort.id, seed: cohort.seed, day },
      vault: await vaultAt(db, cohort.id, 'league', day - 1),
      participants: league.map(strip),
      realActivity,
      carryInCents: num(carry[0]?.carry_out_cents),
      chains,
      chainQueue: queue,
      simulatedId: simIndex => simulatedUuid(cohort.seed, simIndex),
    },
    control: {
      params,
      day,
      vault: await vaultAt(db, cohort.id, 'control', day - 1),
      participants: control.map(strip),
      realActivity: await dayActivity(db, cohort, 'control', day, params),
    },
    meta,
    newSimulated,
  };
}

/** Cuenta balance: payroll, bonus, prizes and withdrawals in; deposits and expenses out. */
export async function accountBalance(db: Db, participantId: string): Promise<number> {
  const rows = await db.query(
    `select coalesce(sum(case when kind in ('payroll','bonus','prize','withdrawal') then cents else -cents end), 0)::bigint as balance
       from movements where participant_id = $1`,
    [participantId],
  );
  return num(rows[0]?.balance);
}

/** Deposits minus withdrawals of the participant on `day`. */
export async function netOnDay(db: Db, participantId: string, day: number): Promise<{ net: number; withdrew: boolean }> {
  const rows = await db.query(
    `select coalesce(sum(case when kind = 'deposit' then cents else -cents end), 0)::bigint as net,
            coalesce(bool_or(kind = 'withdrawal'), false) as withdrew
       from movements where participant_id = $1 and day = $2 and kind in ('deposit','withdrawal')`,
    [participantId, day],
  );
  return { net: num(rows[0]?.net), withdrew: Boolean(rows[0]?.withdrew) };
}

/** Savings value now: shares at the last close price plus today's net movements (they settle at the close). */
export async function savingsNow(db: Db, cohort: Cohort, group: Group, participantId: string): Promise<{ valueCents: number; shares: number }> {
  const vault = await vaultAt(db, cohort.id, group, cohort.currentDay - 1);
  const rows = await db.query('select shares from participants where id = $1', [participantId]);
  const shares = num(rows[0]?.shares);
  const { net } = await netOnDay(db, participantId, cohort.currentDay);
  return { valueCents: Math.floor(shares * sharePrice(vault)) + net, shares };
}
