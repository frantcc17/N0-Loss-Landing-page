// Demo operations behind the API routes (SPEC.md, "API"). Every amount is in cents.
// Money operations write to Postgres and, with testnet on (deps.chain), queue their testnet
// transaction (chain.ts); the queue runs after the response, so the demo never waits for it.

import { createHash, randomBytes } from 'node:crypto';
import { encryptSecret } from '@n0loss/stellar-client';
import { accountJobs, claimJob, cohortJobs, enqueue, movementJob } from './chain.js';
import type { ChainDeps, NewJob } from './chain.js';
import { Pcg64, byArrival, chainEnabled, closeMonth, isQuarterly, parseSeed } from '@n0loss/league-engine';
import type { CloseMonthOutput, MonthResult, Params, ParticipantState } from '@n0loss/league-engine';
import type { Db } from './db.js';
import { loadParams, CURRENT_PARAMS_VERSION } from './params.js';
import {
  accountBalance, aliasFromNumber, buildCloseInputs, chainStateAt, cohortParams, getCohort, getCohortBySeq, getDemoProfile, getOrCreateCohort,
  isClosing, netOnDay, newSeed, savingsNow,
} from './store.js';
import type { Cohort, DemoProfile, Group } from './store.js';
import { computeMetrics, eventsCsv } from './metrics.js';
import { quarterlyLeagueView, quarterlyRules, starTotals } from './quarterly.js';
import { setEmailUpdates } from './reto-emails.js';
import type { MetricsFilter } from './metrics.js';
import { badgesOf, hasStarted, spanishDate, startDateFor } from './cohort-start.js';
import { localDate } from './time.js';

const BPS = 10_000;
/** Simulated ads last 15 seconds (SPEC.md, "Pantallas de la web" and the ads route). */
export const AD_MIN_SECONDS = 15;
/** A real rewarded ad grants its reward when the network says so; the server only rejects instant completions. */
export const REAL_AD_MIN_SECONDS = 5;

/** Real rewarded ads (Google Ad Manager), when configured; otherwise the demo shows the simulated ad. */
export interface AdProvider {
  kind: 'ad_manager';
  /** Ad unit path of the rewarded unit, e.g. /1234567/n0loss_reto_rewarded. */
  unitPath: string;
  /** Publisher id for Google's consent message (Privacy & messaging), e.g. pub-1234567890. */
  cmpPublisherId: string | null;
}
const MAX_EVENTS_PER_CALL = 50;
const TOP_RANKING = 20;
const NEIGHBOURS = 3;

/** Event names accepted by POST /events (SPEC.md, "Métricas"). */
export const ALLOWED_EVENTS = new Set([
  'demo_started', 'survey_answered', 'session_started', 'payroll_claimed', 'event_viewed', 'deposit_made', 'withdrawal_made',
  'league_viewed', 'sponsor_viewed', 'sponsor_clicked', 'ad_completed', 'result_viewed', 'prize_claimed', 'emblem_earned',
  'achievement_earned', 'emblems_viewed', 'shock_resolved', 'loss_viewed', 'invite_sent', 'invite_valid', 'howto_viewed',
  'demo_finished', 'beta_intent', 'chain_turn_chosen', 'chain_viewed', 'card_shared',
  'survey_skipped', 'tutorial_started', 'tutorial_step', 'tutorial_completed', 'tutorial_skipped',
]);

/** The three surveys (SPEC.md, "Encuestas"): at the start, on the loss day and on the last day. */
export const SURVEYS_BY_KIND = {
  start: ['saving_style', 'monthly_savings', 'saving_purpose', 'saving_obstacle'],
  risk: ['custody', 'yield_guaranteed', 'can_lose_savings'],
  final: ['recommend_nps', 'real_deposit_band', 'why_return'],
} as const;

/** Survey questions by day of a cohort: day 1, the day of the vault loss and the last day (22 and 30 with 30 days). */
export function surveyQuestions(params: Params): Record<number, readonly string[]> {
  const lossDay = params.events.shocks.find(s => s.type === 'vault_loss')?.day;
  return {
    1: SURVEYS_BY_KIND.start,
    ...(lossDay !== undefined ? { [lossDay]: SURVEYS_BY_KIND.risk } : {}),
    [params.demo.days]: SURVEYS_BY_KIND.final,
  };
}

export class DemoError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export interface DemoDeps {
  db: Db;
  now: () => Date;
  /** Salt for the pseudonymous id of metric events (anon_id). */
  eventSalt: string;
  /** Emails allowed to read /admin/metrics (ADMIN_EMAILS). */
  adminEmails: readonly string[];
  /** Seed generator for new cohorts; tests inject a fixed one. */
  newSeed?: () => string;
  /** New participants can start only when true (DEMO_ENABLED). Defaults to true. */
  startEnabled?: boolean;
  /** Testnet (phase 6). Without it the demo runs on Postgres only, as in the earlier phases. */
  chain?: ChainDeps;
  /** Team accounts (TEAM_EMAILS, plus ADMIN_EMAILS): they take part but never collect prizes (SPEC.md, "Seguridad"). */
  teamEmails?: readonly string[];
  /** Real rewarded ads (N0Loss income); without it, ads are simulated. */
  adProvider?: AdProvider;
  /** Share of the control group; the params' by default. Tests of the experiment set it. */
  controlShareBps?: number;
  /** Params version of new cohorts; CURRENT_PARAMS_VERSION by default. Tests of earlier versions set it. */
  paramsVersion?: string;
}

/** Is this email one of the team's (admins included)? */
export function isTeamEmail(deps: Pick<DemoDeps, 'adminEmails' | 'teamEmails'>, email: string | undefined): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  return [...deps.adminEmails, ...(deps.teamEmails ?? [])].some(x => x.trim().toLowerCase() === e);
}

/** Queues testnet jobs when testnet is on. */
async function queue(deps: DemoDeps, db: Db, jobs: NewJob[]): Promise<void> {
  if (deps.chain) await enqueue(db, jobs, deps.now());
}

export interface DemoContext {
  profile: DemoProfile;
  cohort: Cohort;
  params: Params;
}

const isPositiveCents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

export function anonId(salt: string, userId: number): string {
  return createHash('sha256').update(`${salt}:${userId}`).digest('hex');
}

/** Records a metric event if the user consented (SPEC.md, "Privacidad"). */
export async function recordEvent(deps: DemoDeps, ctx: DemoContext, event: string, props: Record<string, unknown> = {}, day = ctx.cohort.currentDay): Promise<void> {
  if (!ctx.profile.consentMetrics || !ALLOWED_EVENTS.has(event)) return;
  await deps.db.query(
    'insert into product_events (anon_id, event, props, group_name, cohort_id, day, at) values ($1, $2, $3, $4, $5, $6, $7)',
    [anonId(deps.eventSalt, ctx.profile.userId), event, JSON.stringify(props), ctx.profile.group, ctx.cohort.id, day, deps.now()],
  );
}

/** Loads the demo context of a user; with `forWrite`, refuses while the cohort is closing. */
export async function demoContext(deps: DemoDeps, userId: number, forWrite = false): Promise<DemoContext> {
  const profile = await getDemoProfile(deps.db, userId);
  if (!profile) throw new DemoError(404, 'no_demo', 'Todavía no has empezado la demo.');
  const cohort = await getCohort(deps.db, profile.cohortId);
  if (!cohort) throw new DemoError(500, 'cohort_missing', 'No encontramos tu liga.');
  if (await isClosing(deps.db, cohort)) throw new DemoError(409, 'closing', 'Cerrando el mes. Vuelve a intentarlo en unos minutos.');
  if (forWrite && cohort.closed) throw new DemoError(409, 'finished', 'La demo ha terminado.');
  const params = cohortParams(cohort);
  // A reservation (params v4): nothing moves until the cohort's first day.
  if (forWrite && !hasStarted(cohort, params, deps.now())) throw new DemoError(409, 'not_started', `Tu reto empieza el ${spanishDate(cohort.startDate)}.`);
  return { profile, cohort, params };
}

function requireLeague(ctx: DemoContext): void {
  if (ctx.profile.group !== 'league') throw new DemoError(403, 'control_group', 'Esta sección no está disponible en tu versión de la demo.');
}

// ---------------------------------------------------------------- start

/** Seeded 50/50 draw (SPEC.md, "Grupo"): reproducible from the cohort seed and the user id. */
/** The draw of the experiment. With a control share of 0 (since 2 January 2027) everyone plays in the league. */
export function assignGroup(seed: string, userId: number, params: Params, controlShareBps = params.demo.controlShareBps): Group {
  const draw = new Pcg64(parseSeed(seed), [1, userId]).random();
  return draw < controlShareBps / BPS ? 'control' : 'league';
}

/** Body of POST /demo/start; fields are validated in startDemo. */
export type StartInput = Partial<Record<'objectiveCents' | 'consentMetrics' | 'utmSource' | 'utmCampaign' | 'emailUpdates', unknown>>;

export async function startDemo(deps: DemoDeps, userId: number, input: StartInput, email?: string): Promise<{ group: Group; cohortId: string; day: number; startsOn: string; reserved: boolean }> {
  if (deps.startEnabled === false) throw new DemoError(403, 'demo_closed', 'La demo todavía no está abierta.');
  const version = deps.paramsVersion ?? CURRENT_PARAMS_VERSION;
  const params = loadParams(version);
  if (!isPositiveCents(input.objectiveCents) || input.objectiveCents < params.caps.minObjectiveCents) {
    throw new DemoError(422, 'objective', `El objetivo mínimo es de ${params.caps.minObjectiveCents / 100} nEUR al mes.`);
  }
  if (typeof input.consentMetrics !== 'boolean') throw new DemoError(422, 'consent', 'Indica si aceptas las métricas de uso.');
  if (await getDemoProfile(deps.db, userId)) throw new DemoError(409, 'already_started', 'Ya has empezado la demo.');
  const now = deps.now();
  // Before the joint start (params v4) this reserves a place in the cohort of that date.
  const cohort = await getOrCreateCohort(deps.db, startDateFor(params, now), version, deps.newSeed ?? newSeed);
  const group = assignGroup(cohort.seed, userId, params, deps.controlShareBps);
  const alias = aliasFromNumber(randomBytes(4).readUInt32BE(0));
  const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null);
  // The custodied testnet account (SPEC.md, "API"): its secret is stored encrypted, never in clear.
  const secret = deps.chain ? deps.chain.gateway.newSecret() : null;
  const account = secret && deps.chain ? deps.chain.gateway.publicKeyOf(secret) : null;
  const secretEnc = secret && deps.chain ? encryptSecret(secret, deps.chain.encryptionKey) : null;
  await deps.db.transaction(async tx => {
    await tx.query(
      `insert into demo_profiles (user_id, experiment_group, cohort_id, objective_cents, utm_source, utm_campaign, consent_metrics, started_at,
                                  stellar_account, stellar_secret_enc)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [userId, group, cohort.id, input.objectiveCents, text(input.utmSource), text(input.utmCampaign), input.consentMetrics, now, account, secretEnc],
    );
    const inserted = await tx.query<{ id: string }>(
      'insert into participants (cohort_id, user_id, alias, group_name, joined_day, objective_cents, excluded_from_prizes) values ($1, $2, $3, $4, $5, $6, $7) returning id',
      [cohort.id, userId, alias, group, cohort.currentDay, input.objectiveCents, isTeamEmail(deps, email)],
    );
    // In the background: the cohort's vaults (once) and the participant's account.
    await queue(deps, tx, [...cohortJobs(cohort.id), ...accountJobs(String(inserted[0]?.id))]);
  });
  if (input.emailUpdates === true) await setEmailUpdates(deps.db, userId, true);
  const ctx = await demoContext(deps, userId);
  await recordEvent(deps, ctx, 'demo_started', { objectiveCents: input.objectiveCents });
  return { group, cohortId: cohort.id, day: cohort.currentDay, startsOn: cohort.startDate, reserved: !hasStarted(cohort, params, now) };
}

/** The emails of the reto, on or off, from inside the app. */
export async function changeEmailUpdates(deps: DemoDeps, userId: number, enabled: unknown): Promise<{ emailUpdates: boolean }> {
  if (typeof enabled !== 'boolean') throw new DemoError(422, 'email_updates', 'Indica si quieres recibir los correos.');
  if (!await setEmailUpdates(deps.db, userId, enabled)) throw new DemoError(404, 'no_demo', 'Todavía no has empezado el reto.');
  return { emailUpdates: enabled };
}

// ---------------------------------------------------------------- money

async function insertMovement(db: Db, participantId: string, day: number, kind: string, cents: number, at: Date, reason: string | null = null): Promise<string> {
  const rows = await db.query<{ id: string }>(
    'insert into movements (participant_id, day, kind, cents, reason, occurred_at) values ($1, $2, $3, $4, $5, $6) returning id',
    [participantId, day, kind, cents, reason, at],
  );
  return String(rows[0]?.id);
}

export async function claimPayroll(deps: DemoDeps, userId: number): Promise<{ accountCents: number; bonusCents: number }> {
  const ctx = await demoContext(deps, userId, true);
  const { profile, cohort, params } = ctx;
  const day = cohort.currentDay;
  const bonus = params.events.shocks.find(s => s.type === 'bonus' && s.day === day)?.cents ?? 0;
  const now = deps.now();
  try {
    await deps.db.transaction(async tx => {
      const payroll = await insertMovement(tx, profile.participantId, day, 'payroll', params.demo.payrollCents, now);
      const jobs = [movementJob(profile.participantId, payroll, 'mint', params.demo.payrollCents)];
      // The day-15 extra pay arrives with that day's payroll.
      if (bonus > 0) jobs.push(movementJob(profile.participantId, await insertMovement(tx, profile.participantId, day, 'bonus', bonus, now), 'mint', bonus));
      await queue(deps, tx, jobs);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DemoError(409, 'payroll_claimed', 'Ya has cobrado la nómina de hoy.');
    throw err;
  }
  await recordEvent(deps, ctx, 'payroll_claimed', { bonusCents: bonus });
  return { accountCents: await accountBalance(deps.db, profile.participantId), bonusCents: bonus };
}

export async function makeDeposit(deps: DemoDeps, userId: number, amount: unknown): Promise<{ accountCents: number; savingsCents: number; netTodayCents: number; objectiveReached: boolean }> {
  if (!isPositiveCents(amount)) throw new DemoError(422, 'amount', 'Indica un importe válido.');
  const ctx = await demoContext(deps, userId, true);
  const { profile, cohort, params } = ctx;
  if (amount > await accountBalance(deps.db, profile.participantId)) throw new DemoError(422, 'insufficient_account', 'No tienes suficiente saldo en la Cuenta.');
  const savings = await savingsNow(deps.db, cohort, profile.group, profile.participantId);
  if (savings.valueCents + amount > params.caps.perAccountCents) {
    throw new DemoError(422, 'cap', `El Ahorro no puede superar ${params.caps.perAccountCents / 100} nEUR.`);
  }
  await deps.db.transaction(async tx => {
    const id = await insertMovement(tx, profile.participantId, cohort.currentDay, 'deposit', amount, deps.now());
    await queue(deps, tx, [movementJob(profile.participantId, id, 'vault_deposit', amount)]);
  });
  const { net } = await netOnDay(deps.db, profile.participantId, cohort.currentDay);
  await recordEvent(deps, ctx, 'deposit_made', { amountCents: amount });
  return {
    accountCents: await accountBalance(deps.db, profile.participantId),
    savingsCents: savings.valueCents + amount,
    netTodayCents: net,
    objectiveReached: net >= profile.objectiveCents,
  };
}

export async function makeWithdrawal(deps: DemoDeps, userId: number, amount: unknown, reason: unknown): Promise<{ accountCents: number; savingsCents: number; netTodayCents: number }> {
  if (!isPositiveCents(amount)) throw new DemoError(422, 'amount', 'Indica un importe válido.');
  const ctx = await demoContext(deps, userId, true);
  const { profile, cohort } = ctx;
  const savings = await savingsNow(deps.db, cohort, profile.group, profile.participantId);
  if (amount > savings.valueCents) throw new DemoError(422, 'insufficient_savings', 'No tienes tanto en el Ahorro.');
  const why = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 200) : null;
  await deps.db.transaction(async tx => {
    const id = await insertMovement(tx, profile.participantId, cohort.currentDay, 'withdrawal', amount, deps.now(), why);
    await queue(deps, tx, [movementJob(profile.participantId, id, 'vault_withdraw', amount)]);
  });
  await recordEvent(deps, ctx, 'withdrawal_made', { amountCents: amount, withReason: why !== null });
  const { net } = await netOnDay(deps.db, profile.participantId, cohort.currentDay);
  return { accountCents: await accountBalance(deps.db, profile.participantId), savingsCents: savings.valueCents - amount, netTodayCents: net };
}

export async function changeObjective(deps: DemoDeps, userId: number, objective: unknown): Promise<{ objectiveCents: number; objectiveNextCents: number | null }> {
  const ctx = await demoContext(deps, userId, true);
  const { profile, params } = ctx;
  if (!isPositiveCents(objective) || objective < params.caps.minObjectiveCents) {
    throw new DemoError(422, 'objective', `El objetivo mínimo es de ${params.caps.minObjectiveCents / 100} nEUR al mes.`);
  }
  if (objective >= profile.objectiveCents) {
    // Increases (and confirming the current objective) apply now and cancel a pending decrease.
    await deps.db.transaction(async tx => {
      await tx.query('update demo_profiles set objective_cents = $2, objective_next_cents = null where user_id = $1', [userId, objective]);
      await tx.query('update participants set objective_cents = $2 where id = $1', [profile.participantId, objective]);
    });
    return { objectiveCents: objective, objectiveNextCents: null };
  }
  await deps.db.query('update demo_profiles set objective_next_cents = $2 where user_id = $1', [userId, objective]);
  return { objectiveCents: profile.objectiveCents, objectiveNextCents: objective };
}

export async function resolveShock(deps: DemoDeps, userId: number, fromSavings: unknown): Promise<{ accountCents: number; savingsCents: number }> {
  const ctx = await demoContext(deps, userId, true);
  const { profile, cohort, params } = ctx;
  const shock = params.events.shocks.find(s => s.type === 'expense' && s.day === cohort.currentDay);
  if (!shock?.cents) throw new DemoError(409, 'no_shock', 'Hoy no hay ningún imprevisto.');
  const cost = -shock.cents;
  const paid = await deps.db.query("select 1 from movements where participant_id = $1 and day = $2 and kind = 'expense'", [profile.participantId, cohort.currentDay]);
  if (paid.length > 0) throw new DemoError(409, 'shock_resolved', 'Ya has cubierto el imprevisto de hoy.');
  const takeFromSavings = fromSavings === undefined ? 0 : fromSavings;
  if (typeof takeFromSavings !== 'number' || !Number.isInteger(takeFromSavings) || takeFromSavings < 0 || takeFromSavings > cost) {
    throw new DemoError(422, 'amount', 'Indica cuánto quieres sacar del Ahorro.');
  }
  const account = await accountBalance(deps.db, profile.participantId);
  const savings = await savingsNow(deps.db, cohort, profile.group, profile.participantId);
  if (takeFromSavings > savings.valueCents) throw new DemoError(422, 'insufficient_savings', 'No tienes tanto en el Ahorro.');
  if (account + takeFromSavings < cost) throw new DemoError(422, 'insufficient_account', 'Con eso no cubres el gasto: saca más del Ahorro.');
  const now = deps.now();
  try {
    await deps.db.transaction(async tx => {
      const jobs: NewJob[] = [];
      if (takeFromSavings > 0) {
        jobs.push(movementJob(profile.participantId, await insertMovement(tx, profile.participantId, cohort.currentDay, 'withdrawal', takeFromSavings, now, shock.label), 'vault_withdraw', takeFromSavings));
      }
      // The expense leaves the Cuenta: on testnet it goes back to the issuer.
      jobs.push(movementJob(profile.participantId, await insertMovement(tx, profile.participantId, cohort.currentDay, 'expense', cost, now, shock.label), 'burn', cost));
      await queue(deps, tx, jobs);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DemoError(409, 'shock_resolved', 'Ya has cubierto el imprevisto de hoy.');
    throw err;
  }
  await recordEvent(deps, ctx, 'shock_resolved', { fromSavingsCents: takeFromSavings });
  return { accountCents: await accountBalance(deps.db, profile.participantId), savingsCents: savings.valueCents - takeFromSavings };
}

// ---------------------------------------------------------------- prizes

/**
 * POST /demo/claims/:day (SPEC.md): collects the prize (and, in v2, the chain payout) of a closed
 * day. The Cuenta is credited at once; on testnet the claim against LeaguePool is queued.
 * Idempotent: a second call returns the same claim.
 */
export async function claimPrize(deps: DemoDeps, userId: number, day: unknown): Promise<{ day: number; amountCents: number; claimed: true; txHash: string | null }> {
  const ctx = await demoContext(deps, userId, true);
  requireLeague(ctx);
  const { profile, cohort, params } = ctx;
  if (typeof day !== 'number' || !Number.isInteger(day)) throw new DemoError(422, 'day', 'Indica el día del premio.');
  const claim = (await deps.db.query('select amount_cents, claimed_at, tx_hash from claims where participant_id = $1 and day = $2', [profile.participantId, day]))[0];
  if (!claim) throw new DemoError(404, 'no_claim', 'No tienes premio ese día.');
  const amount = Number(claim.amount_cents);
  if (claim.claimed_at !== null && claim.claimed_at !== undefined) {
    return { day, amountCents: amount, claimed: true, txHash: claim.tx_hash === null || claim.tx_hash === undefined ? null : String(claim.tx_hash) };
  }
  // The window counts days of the demo after the close of that day.
  if (cohort.currentDay - day > params.prizes.claimWindowDays) {
    throw new DemoError(409, 'claim_expired', `El plazo para reclamar es de ${params.prizes.claimWindowDays} días.`);
  }
  const now = deps.now();
  await deps.db.transaction(async tx => {
    const marked = await tx.query('update claims set claimed_at = $3 where participant_id = $1 and day = $2 and claimed_at is null returning day', [profile.participantId, day, now]);
    if (marked.length === 0) return; // another request claimed it meanwhile
    await insertMovement(tx, profile.participantId, cohort.currentDay, 'prize', amount, now, `Premio del día ${day}`);
    await queue(deps, tx, [claimJob(profile.participantId, day)]);
  });
  await recordEvent(deps, ctx, 'prize_claimed', { resultDay: day, amountCents: amount });
  return { day, amountCents: amount, claimed: true, txHash: null };
}

// ---------------------------------------------------------------- ads

async function completedAdsToday(db: Db, participantId: string, day: number): Promise<number> {
  const rows = await db.query<{ n: number }>('select count(*)::int as n from ad_views where participant_id = $1 and day = $2 and completed', [participantId, day]);
  return Number(rows[0]?.n ?? 0);
}

export async function startAd(deps: DemoDeps, userId: number, adId: string): Promise<{ viewId: string; minSeconds: number }> {
  const ctx = await demoContext(deps, userId, true);
  if (await completedAdsToday(deps.db, ctx.profile.participantId, ctx.cohort.currentDay) >= ctx.params.ads.maxPerDay) {
    throw new DemoError(409, 'ads_limit', 'Ya has visto los anuncios de hoy.');
  }
  const rows = await deps.db.query<{ id: string }>(
    'insert into ad_views (participant_id, day, ad_id, at) values ($1, $2, $3, $4) returning id',
    [ctx.profile.participantId, ctx.cohort.currentDay, adId.slice(0, 64), deps.now()],
  );
  return { viewId: String(rows[0]?.id), minSeconds: adMinSeconds(deps) };
}

const adMinSeconds = (deps: DemoDeps): number => (deps.adProvider ? REAL_AD_MIN_SECONDS : AD_MIN_SECONDS);

export async function completeAd(deps: DemoDeps, userId: number, adId: string): Promise<{ adsRemaining: number; poolCents: number }> {
  const ctx = await demoContext(deps, userId, true);
  const { profile, cohort, params } = ctx;
  const done = await completedAdsToday(deps.db, profile.participantId, cohort.currentDay);
  if (done >= params.ads.maxPerDay) throw new DemoError(409, 'ads_limit', 'Ya has visto los anuncios de hoy.');
  const views = await deps.db.query<{ id: string; at: unknown }>(
    `select id, at from ad_views where participant_id = $1 and day = $2 and ad_id = $3 and not completed order by at desc limit 1`,
    [profile.participantId, cohort.currentDay, adId.slice(0, 64)],
  );
  const view = views[0];
  if (!view) throw new DemoError(409, 'ad_not_started', 'Este anuncio no se ha mostrado.');
  const now = deps.now();
  if (now.getTime() - new Date(String(view.at)).getTime() < adMinSeconds(deps) * 1000) {
    throw new DemoError(409, 'ad_too_short', 'El anuncio todavía no ha terminado.');
  }
  await deps.db.query('update ad_views set completed = true, completed_at = $2 where id = $1', [view.id, now]);
  await recordEvent(deps, ctx, 'ad_completed', { adId, real: deps.adProvider !== undefined });
  // In the league the ad also adds to its test pool; in control it only counts as activity in the challenge.
  return { adsRemaining: params.ads.maxPerDay - done - 1, poolCents: profile.group === 'league' ? params.ads.poolCentsPerDemoAd : 0 };
}

// ---------------------------------------------------------------- Premio fundador (founderPot)

export interface FounderPotView {
  /** Amount of the next prize announced by an admin (N0Loss funds it); null until the first one. */
  amountCents: number | null;
  asOf: string | null;
  note: string | null;
  /** Ads completed in the whole challenge (all cohorts) and by this participant. */
  totalViews: number;
  myViews: number;
  activeDays: number;
  requiredActiveDays: number;
  eligible: boolean;
}

async function latestFounderPot(db: Db): Promise<{ amountCents: number | null; asOf: string | null; note: string | null }> {
  const r = (await db.query('select amount_cents, as_of::text as as_of, note from founder_pot_updates order by as_of desc, id desc limit 1'))[0];
  return r ? { amountCents: Number(r.amount_cents), asOf: String(r.as_of), note: r.note === null ? null : String(r.note) } : { amountCents: null, asOf: null, note: null };
}

/** Active days for the Premio fundador: days with a deposit into the Ahorro. The payroll does not count (it arrives by itself), nor do ads: Google forbids rewarding a view with money. */
async function activeDaysOf(db: Db, participantId: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    "select count(distinct day)::int as n from movements where participant_id = $1 and kind = 'deposit'",
    [participantId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function founderPotView(deps: DemoDeps, ctx: DemoContext): Promise<FounderPotView | null> {
  const required = ctx.params.founderPot?.requiredActiveDays;
  if (required === undefined) return null;
  const pot = await latestFounderPot(deps.db);
  const views = (await deps.db.query<{ total: number; mine: number }>(
    'select count(*)::int as total, count(*) filter (where participant_id = $1)::int as mine from ad_views where completed',
    [ctx.profile.participantId],
  ))[0];
  const activeDays = await activeDaysOf(deps.db, ctx.profile.participantId);
  return { ...pot, totalViews: Number(views?.total ?? 0), myViews: Number(views?.mine ?? 0), activeDays, requiredActiveDays: required, eligible: activeDays >= required };
}

/** Admin: announces the amount of the next Premio fundador, which N0Loss pays from its own funds. */
export async function setFounderPot(deps: DemoDeps, email: string, input: { amountCents?: unknown; asOf?: unknown; note?: unknown }): Promise<{ amountCents: number; asOf: string }> {
  requireAdmin(deps, email);
  const amount = input.amountCents;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0) throw new DemoError(422, 'amount', 'Indica un importe válido en céntimos.');
  const asOf = typeof input.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.asOf) ? input.asOf : localDate(deps.now(), 'Europe/Madrid');
  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 300) : null;
  await deps.db.query('insert into founder_pot_updates (amount_cents, as_of, note, created_by) values ($1, $2, $3, $4)', [amount, asOf, note, email.toLowerCase()]);
  return { amountCents: amount, asOf };
}

// ---------------------------------------------------------------- surveys and events

export async function answerSurvey(deps: DemoDeps, userId: number, day: unknown, answers: unknown): Promise<{ saved: number }> {
  const ctx = await demoContext(deps, userId);
  const questions = typeof day === 'number' ? surveyQuestions(ctx.params)[day] : undefined;
  if (!questions || typeof day !== 'number') throw new DemoError(422, 'survey_day', 'No hay encuesta ese día.');
  if (day > ctx.cohort.currentDay) throw new DemoError(409, 'survey_not_open', 'Esa encuesta todavía no está disponible.');
  if (typeof answers !== 'object' || answers === null) throw new DemoError(422, 'answers', 'Faltan las respuestas.');
  const entries = Object.entries(answers).filter(([q, a]) => questions.includes(q) && typeof a === 'string' && a.trim());
  if (entries.length === 0) throw new DemoError(422, 'answers', 'Faltan las respuestas.');
  const now = deps.now();
  for (const [question, answer] of entries) {
    await deps.db.query(
      `insert into survey_answers (user_id, day, question, answer, at) values ($1, $2, $3, $4, $5)
       on conflict (user_id, day, question) do update set answer = excluded.answer, at = excluded.at`,
      [userId, day, question, String(answer).trim().slice(0, 1000), now],
    );
  }
  await recordEvent(deps, ctx, 'survey_answered', { surveyDay: day, questions: entries.length });
  return { saved: entries.length };
}

export async function recordClientEvents(deps: DemoDeps, userId: number, events: unknown): Promise<{ accepted: number; rejected: number }> {
  if (!Array.isArray(events)) throw new DemoError(422, 'events', 'Se esperaba una lista de eventos.');
  if (events.length > MAX_EVENTS_PER_CALL) throw new DemoError(413, 'too_many_events', `Como máximo ${MAX_EVENTS_PER_CALL} eventos por llamada.`);
  const ctx = await demoContext(deps, userId);
  let accepted = 0;
  for (const e of events as unknown[]) {
    const item = (typeof e === 'object' && e !== null ? e : {}) as { event?: unknown; props?: unknown };
    if (typeof item.event !== 'string' || !ALLOWED_EVENTS.has(item.event)) continue;
    const props = typeof item.props === 'object' && item.props !== null ? (item.props as Record<string, unknown>) : {};
    await recordEvent(deps, ctx, item.event, props);
    if (ctx.profile.consentMetrics) accepted += 1;
  }
  return { accepted, rejected: events.length - accepted };
}

// ---------------------------------------------------------------- reads

/** Runs today's close without saving it: the provisional ranking (league group only). */
async function previewLeague(deps: DemoDeps, cohort: Cohort): Promise<{ results: MonthResult[]; aliases: Map<string, string>; pool: CloseMonthOutput['pool']; out: CloseMonthOutput; before: ParticipantState[] }> {
  const inputs = await buildCloseInputs(deps.db, cohort, cohort.currentDay);
  const out = closeMonth(inputs.league);
  const aliases = new Map([...inputs.meta].map(([id, m]) => [id, m.alias]));
  return { results: out.results, aliases, pool: out.pool, out, before: inputs.league.participants };
}

// ---------------------------------------------------------------- chain at the cap (params v2)

/**
 * The participant's chain as of the last close, with today's provisional pot. `choosing` is
 * true on the first day of the chain, when real members pick their turn.
 */
async function chainView(deps: DemoDeps, ctx: DemoContext, preview: Awaited<ReturnType<typeof previewLeague>>): Promise<Record<string, unknown>> {
  const { profile, cohort, params } = ctx;
  if (!chainEnabled(params)) return { status: 'off' };
  const me = profile.participantId;
  const { chains, queue } = await chainStateAt(deps.db, cohort.id, cohort.currentDay - 1);
  const chain = chains.find(c => !c.finished && c.members.some(m => m.participantId === me && !m.left));
  if (!chain) return { status: queue.some(q => q.participantId === me) ? 'queued' : 'none' };
  const month = cohort.currentDay - chain.formedDay;
  const choices = await deps.db.query<{ participant_id: string; turn: number }>('select participant_id, turn from chain_turn_choices where chain_id = $1', [chain.id]);
  const chosen = new Map(choices.map(c => [String(c.participant_id), Number(c.turn)]));
  const mine = chain.members.find(m => m.participantId === me);
  const today = preview.out.chainPayouts.find(p => p.chainId === chain.id);
  const aliasOf = (id: string | null): string | null => (id === null ? null : (preview.aliases.get(id) ?? null));
  return {
    status: 'member',
    chainId: chain.id,
    months: chain.months,
    month,
    choosing: month === 1 && (mine?.turn ?? null) === null,
    turn: mine?.turn ?? null,
    chosenTurn: chosen.get(me) ?? null,
    // Turns already chosen by members who arrived before you: they keep them.
    takenTurns: chain.members.filter(m => m.participantId !== me && mine !== undefined && byArrival(m, mine) < 0 && chosen.has(m.participantId)).map(m => chosen.get(m.participantId)),
    potTodayCents: today?.potCents ?? 0,
    holderToday: aliasOf(today?.holderId ?? null),
    youCollectToday: today?.holderId === me,
    members: chain.members.map(m => ({ alias: aliasOf(m.participantId), turn: m.turn, paid: m.paid, left: m.left, you: m.participantId === me })),
  };
}

export async function chooseChainTurn(deps: DemoDeps, userId: number, turn: unknown): Promise<{ chainId: string; turn: number }> {
  const ctx = await demoContext(deps, userId, true);
  requireLeague(ctx);
  const { profile, cohort } = ctx;
  const { chains } = await chainStateAt(deps.db, cohort.id, cohort.currentDay - 1);
  const chain = chains.find(c => !c.finished && c.formedDay === cohort.currentDay - 1 && c.members.some(m => m.participantId === profile.participantId));
  const mine = chain?.members.find(m => m.participantId === profile.participantId);
  if (!chain || !mine) throw new DemoError(409, 'no_turn_choice', 'Hoy no puedes elegir turno en ninguna cadena.');
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 1 || turn > chain.months) {
    throw new DemoError(422, 'turn', `Elige un turno entre 1 y ${chain.months}.`);
  }
  const earlier = chain.members.filter(m => m.participantId !== mine.participantId && byArrival(m, mine) < 0).map(m => m.participantId);
  if (earlier.length > 0) {
    const taken = await deps.db.query('select 1 from chain_turn_choices where chain_id = $1 and turn = $2 and participant_id = any($3::uuid[])', [chain.id, turn, earlier]);
    if (taken.length > 0) throw new DemoError(409, 'turn_taken', 'Ese turno ya lo ha elegido alguien que llegó antes al tope.');
  }
  await deps.db.query(
    `insert into chain_turn_choices (participant_id, chain_id, turn, chosen_at) values ($1, $2, $3, $4)
     on conflict (participant_id, chain_id) do update set turn = excluded.turn, chosen_at = excluded.chosen_at`,
    [profile.participantId, chain.id, turn, deps.now()],
  );
  await recordEvent(deps, ctx, 'chain_turn_chosen', { turn, months: chain.months });
  return { chainId: chain.id, turn };
}

export async function getState(deps: DemoDeps, userId: number): Promise<Record<string, unknown>> {
  const ctx = await demoContext(deps, userId);
  const { profile, cohort, params } = ctx;
  if (!hasStarted(cohort, params, deps.now())) return reservedState(deps, ctx);
  const day = cohort.currentDay;
  const savings = await savingsNow(deps.db, cohort, profile.group, profile.participantId);
  const { net, withdrew } = await netOnDay(deps.db, profile.participantId, day);
  const payroll = await deps.db.query("select 1 from movements where participant_id = $1 and day = $2 and kind = 'payroll'", [profile.participantId, day]);
  const shock = params.events.shocks.find(s => s.day === day) ?? null;
  const answered = await deps.db.query<{ day: number }>('select distinct day from survey_answers where user_id = $1', [userId]);
  const answeredDays = new Set(answered.map(r => Number(r.day)));
  const lossDay = params.events.shocks.find(s => s.type === 'vault_loss')?.day ?? 0;
  // Day 1 at the start, the loss survey once the loss day is closed, the last one when the demo ends.
  const surveyOpen = (d: number): boolean => (d === 1 ? true : d === lossDay ? day > lossDay || cohort.closed : d === params.demo.days ? cohort.closed : d <= day);
  const questionsByDay = surveyQuestions(params);
  const pendingSurveys = Object.keys(questionsByDay).map(Number).filter(d => surveyOpen(d) && !answeredDays.has(d));
  const state: Record<string, unknown> = {
    cohortSeq: cohort.seq,
    rules: {
      days: params.demo.days,
      payrollCents: params.demo.payrollCents,
      annualYieldBps: params.yield.annualBps,
      investedBps: params.yield.investedBps,
      split: { userBps: params.yield.splitUserBps, poolBps: params.yield.splitPoolBps, treasuryBps: params.yield.splitTreasuryBps },
      capCents: params.caps.perAccountCents,
      minObjectiveCents: params.caps.minObjectiveCents,
      minBalanceForPrizeCents: params.caps.minBalanceForPrizeCents,
      maxAdsPerDay: params.ads.maxPerDay,
      adPoolCents: params.ads.poolCentsPerDemoAd,
      adSeconds: adMinSeconds(deps),
      adProvider: deps.adProvider ?? null,
      participantsPerLeague: params.demo.participantsPerLeague,
      claimWindowDays: params.prizes.claimWindowDays,
      shocks: params.events.shocks,
      // v1/v2: monthly ranking by points; v3: quarterly prize by streak rung and turn.
      model: isQuarterly(params) ? 'quarterly' : 'monthly',
      ...(isQuarterly(params)
        ? { cutBps: null, calendarChallengeEmblems: 0, doubleEmblemDays: [], chain: null, quarterly: quarterlyRules(params) }
        : {
          cutBps: params.prizes.cutBps,
          calendarChallengeEmblems: params.emblems.calendarChallenge,
          doubleEmblemDays: params.emblems.doubleDays,
          chain: params.chain?.enabled ? { size: params.chain.size, months: params.chain.months, minMonths: params.chain.minMonths, achievements: params.chain.achievements } : null,
          quarterly: null,
        }),
    },
    pendingSurveys,
    surveyQuestions: questionsByDay,
    day,
    simulatedMonth: day,
    calendarChallenge: params.events.calendar[(day - 1) % params.events.calendar.length] ?? null,
    finished: cohort.closed,
    group: profile.group,
    alias: profile.alias,
    teamAccount: profile.excludedFromPrizes,
    /** First day in the league of whoever started in the control group; null for the rest. */
    leagueFromDay: profile.leagueFromDay,
    emailUpdates: profile.emailUpdates,
    /** The custodied testnet account (phase 6), to look it up in an explorer. */
    stellarAccount: profile.stellarAccount,
    accountCents: await accountBalance(deps.db, profile.participantId),
    savings: { shares: savings.shares, valueCents: savings.valueCents },
    objectiveCents: profile.objectiveCents,
    objectiveNextCents: profile.objectiveNextCents,
    netTodayCents: net,
    withdrewToday: withdrew,
    payrollClaimed: payroll.length > 0,
    /** So far: what the savings earned (their value minus the participant's own net savings) and the prizes collected. */
    totals: {
      earnedCents: savings.valueCents - net - Number((await deps.db.query('select coalesce(sum(net_cents), 0) as net from month_results where participant_id = $1 and day < $2', [profile.participantId, day]))[0]?.net ?? 0),
      ...(profile.group === 'league' ? { prizeCents: Number((await deps.db.query('select coalesce(sum(amount_cents), 0) as cents from claims where participant_id = $1 and claimed_at is not null', [profile.participantId]))[0]?.cents ?? 0) } : {}),
    },
    /** Closed months and whether each was complied, for the 30-month dial of the web. */
    history: (await deps.db.query('select day, complied from month_results where participant_id = $1 order by day', [profile.participantId]))
      .map(r => ({ day: Number(r.day), complied: Boolean(r.complied) })),
    event: shock ? { type: shock.type, label: shock.label, cents: shock.cents ?? null, bps: shock.bps ?? null } : null,
    eventResolved: shock?.type === 'expense'
      ? (await deps.db.query("select 1 from movements where participant_id = $1 and day = $2 and kind = 'expense'", [profile.participantId, day])).length > 0
      : false,
  };
  // Ads and the Premio fundador are for both groups of the experiment.
  const adsDone = await completedAdsToday(deps.db, profile.participantId, day);
  state.adsRemaining = Math.max(0, params.ads.maxPerDay - adsDone);
  state.founderPot = await founderPotView(deps, ctx);
  if (profile.group === 'league') {
    const preview = await previewLeague(deps, cohort);
    const mine = preview.results.find(r => r.participantId === profile.participantId);
    const totals = await deps.db.query<{ emblems: Record<string, number> }>('select emblems from month_results where participant_id = $1', [profile.participantId]);
    const emblems: Record<string, number> = {};
    for (const row of totals) for (const [k, v] of Object.entries(row.emblems ?? {})) emblems[k] = (emblems[k] ?? 0) + Number(v);
    const achievements = await deps.db.query<{ achievements: string[]; streak: number }>('select achievements, streak from participants where id = $1', [profile.participantId]);
    if (isQuarterly(params)) {
      const mineAchievements = achievements[0]?.achievements ?? [];
      Object.assign(state, {
        provisional: mine ? { complied: mine.complied, prizeCents: mine.prizeCents, winner: mine.winner, quarter: mine.quarter ?? null } : null,
        stars: await starTotals(deps.db, profile.participantId),
        badges: params.badges ? await badgesOf(deps.db, userId, mineAchievements) : null,
        emblems: {},
        achievements: mineAchievements,
        streak: Number(achievements[0]?.streak ?? 0),
        chain: { status: 'off' },
      });
      return state;
    }
    Object.assign(state, {
      provisional: mine ? { rank: mine.rank, tier: mine.tier, pointsTotal: mine.ptsTotal, prizeCents: mine.prizeCents, complied: mine.complied, maintenance: mine.maintenance } : null,
      emblems,
      achievements: achievements[0]?.achievements ?? [],
      chain: await chainView(deps, ctx, preview),
    });
  }
  return state;
}

/** State of a reservation: who you are, when it starts and the rules you will play by (params v4). */
async function reservedState(deps: DemoDeps, ctx: DemoContext): Promise<Record<string, unknown>> {
  const { profile, cohort, params } = ctx;
  return {
    reserved: true,
    startsOn: cohort.startDate,
    cohortSeq: cohort.seq,
    group: profile.group,
    alias: profile.alias,
    teamAccount: profile.excludedFromPrizes,
    objectiveCents: profile.objectiveCents,
    objectiveNextCents: profile.objectiveNextCents,
    stellarAccount: profile.stellarAccount,
    badges: isQuarterly(params) && params.badges ? await badgesOf(deps.db, profile.userId, []) : null,
    rules: {
      days: params.demo.days,
      payrollCents: params.demo.payrollCents,
      minObjectiveCents: params.caps.minObjectiveCents,
      capCents: params.caps.perAccountCents,
      model: isQuarterly(params) ? 'quarterly' : 'monthly',
      quarterly: isQuarterly(params) ? quarterlyRules(params) : null,
    },
  };
}

export async function getLeague(deps: DemoDeps, userId: number): Promise<Record<string, unknown>> {
  const ctx = await demoContext(deps, userId);
  requireLeague(ctx);
  const { profile, cohort, params } = ctx;
  const preview = await previewLeague(deps, cohort);
  if (isQuarterly(params)) {
    await recordEvent(deps, ctx, 'league_viewed');
    return quarterlyLeagueView(deps.db, params, cohort, profile.participantId, preview);
  }
  const ranked = preview.results.filter(r => r.rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const row = (r: MonthResult) => ({
    rank: r.rank, alias: preview.aliases.get(r.participantId) ?? '', pointsTotal: r.ptsTotal, tier: r.tier, prizeCents: r.prizeCents, you: r.participantId === profile.participantId,
  });
  const mine = preview.results.find(r => r.participantId === profile.participantId) ?? null;
  const myIndex = mine?.rank ? mine.rank - 1 : -1;
  const lastWinner = [...ranked].reverse().find(r => r.winner) ?? null;
  await recordEvent(deps, ctx, 'league_viewed');
  return {
    day: cohort.currentDay,
    top: ranked.slice(0, TOP_RANKING).map(row),
    neighbours: myIndex >= 0 ? ranked.slice(Math.max(0, myIndex - NEIGHBOURS), myIndex + NEIGHBOURS + 1).map(row) : [],
    you: mine ? {
      rank: mine.rank, complied: mine.complied, eligible: mine.rank !== null, tier: mine.tier, prizeCents: mine.prizeCents,
      points: { constancy: mine.ptsConstancy, improvement: mine.ptsImprovement, streak: mine.ptsStreak, total: mine.ptsTotal },
      distanceToCut: lastWinner ? Math.max(0, lastWinner.ptsTotal - mine.ptsTotal) : null,
    } : null,
    pool: preview.pool,
    sponsor: params.sponsor.enabled ? { name: params.sponsor.name, monthlyCents: params.sponsor.monthlyCents } : null,
  };
}

/** One line of GET /demo/movements. The kind gives the direction, as in the movements table. */
export interface MovementView {
  id: string;
  day: number;
  kind: 'payroll' | 'deposit' | 'withdrawal' | 'expense' | 'bonus' | 'prize';
  cents: number;
  reason: string | null;
  occurredAt: string;
  /** Testnet transaction of this movement; a prize takes its claim's. */
  txHash: string | null;
}

const MOVEMENTS_LIMIT = 300;

/**
 * GET /demo/movements: the participant's own movements, newest first, with their testnet
 * transaction when there is one. `testnet` says whether the demo mirrors them on Stellar
 * testnet, so the web can tell "pending" from "not on testnet". Both groups see it.
 */
export async function getMovements(deps: DemoDeps, userId: number): Promise<{ testnet: boolean; stellarAccount: string | null; movements: MovementView[] }> {
  const ctx = await demoContext(deps, userId);
  const { profile } = ctx;
  const rows = await deps.db.query(
    `select m.id, m.day, m.kind, m.cents, m.reason, m.occurred_at, coalesce(m.tx_hash, c.tx_hash) as tx_hash
       from movements m
       left join claims c on m.kind = 'prize' and c.participant_id = m.participant_id and c.claimed_at = m.occurred_at
      where m.participant_id = $1
      order by m.occurred_at desc, m.day desc, m.id desc
      limit ${MOVEMENTS_LIMIT}`,
    [profile.participantId],
  );
  const movements = rows.map(r => ({
    id: String(r.id),
    day: Number(r.day),
    kind: String(r.kind) as MovementView['kind'],
    cents: Number(r.cents),
    reason: r.reason === null || r.reason === undefined ? null : String(r.reason),
    occurredAt: new Date(String(r.occurred_at instanceof Date ? r.occurred_at.toISOString() : r.occurred_at)).toISOString(),
    txHash: r.tx_hash === null || r.tx_hash === undefined || r.tx_hash === '' ? null : String(r.tx_hash),
  }));
  return { testnet: Boolean(deps.chain), stellarAccount: profile.stellarAccount ?? null, movements };
}

export async function getResults(deps: DemoDeps, userId: number, day: unknown): Promise<Record<string, unknown>> {
  const ctx = await demoContext(deps, userId);
  const { profile, cohort } = ctx;
  const closedUpTo = cohort.closed ? cohort.currentDay : cohort.currentDay - 1;
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > closedUpTo) throw new DemoError(404, 'not_closed', 'Ese día todavía no se ha cerrado.');
  const rows = await deps.db.query('select * from month_results where participant_id = $1 and day = $2', [profile.participantId, day]);
  const r = rows[0];
  if (!r) throw new DemoError(404, 'no_result', 'No hay resultado para ese día.');
  const base = { day, netCents: Number(r.net_cents), savingsCents: Number(r.savings_cents), complied: Boolean(r.complied) };
  if (profile.group === 'control') return base;
  const pool = (await deps.db.query("select * from pools where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, day]))[0];
  const claim = (await deps.db.query('select amount_cents, claimed_at, source, tx_hash from claims where participant_id = $1 and day = $2', [profile.participantId, day]))[0];
  await recordEvent(deps, ctx, 'result_viewed', { resultDay: day });
  const previous = (await deps.db.query('select savings_cents from month_results where participant_id = $1 and day = $2', [profile.participantId, day - 1]))[0];
  return {
    ...base,
    // The change in the value of the savings that the participant's own movements do not explain.
    earnedCents: base.savingsCents - Number(previous?.savings_cents ?? 0) - base.netCents,
    points: { constancy: Number(r.pts_constancy), improvement: Number(r.pts_improvement), streak: Number(r.pts_streak), total: Number(r.pts_total) },
    rank: r.rank === null ? null : Number(r.rank),
    tier: r.tier === null ? null : Number(r.tier),
    prizeCents: Number(r.prize_cents),
    claim: claim ? {
      amountCents: Number(claim.amount_cents), claimed: claim.claimed_at !== null, source: String(claim.source ?? 'league'),
      txHash: claim.tx_hash === null || claim.tx_hash === undefined ? null : String(claim.tx_hash),
    } : null,
    inLeague: r.in_league !== false,
    maintenance: r.maintenance === true,
    chain: r.chain ?? null,
    emblems: r.emblems,
    achievements: r.achievements,
    challengeDone: Boolean(r.challenge_done),
    // v3: the quarter (rung, aspirant, turn...) and the stars of this close; null in v1/v2.
    quarter: r.quarter ?? null,
    stars: r.stars ?? null,
    pool: pool ? {
      yieldCents: Number(pool.yield_cents), adsCents: Number(pool.ads_cents), sponsorCents: Number(pool.sponsor_cents), carryInCents: Number(pool.carry_in_cents),
      totalCents: Number(pool.total_cents), chainsCents: Number(pool.chains_cents ?? 0), distributedCents: Number(pool.distributed_cents),
      carryOutCents: Number(pool.carry_out_cents), quarter: pool.quarter ?? null,
    } : null,
  };
}

/** Public verification data of a closed day: parameters, seed and anonymised results (SPEC.md). */
export async function getVerification(deps: DemoDeps, cohortRef: string, day: unknown): Promise<Record<string, unknown>> {
  const cohort = /^\d+$/.test(cohortRef) ? await getCohortBySeq(deps.db, Number(cohortRef)) : await getCohort(deps.db, cohortRef).catch(() => null);
  if (!cohort) throw new DemoError(404, 'no_cohort', 'No existe esa liga.');
  const closedUpTo = cohort.closed ? cohort.currentDay : cohort.currentDay - 1;
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > closedUpTo) throw new DemoError(404, 'not_closed', 'Ese día todavía no se ha cerrado.');
  const pool = (await deps.db.query("select * from pools where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, day]))[0];
  const rows = await deps.db.query(
    `select p.alias, p.sim_profile is not null as simulated, r.net_cents, r.savings_cents, r.complied, r.pts_constancy, r.pts_improvement,
            r.pts_streak, r.pts_total, r.rank, r.tier, r.prize_cents, r.emblems, r.quarter, r.stars
       from month_results r join participants p on p.id = r.participant_id
      where p.cohort_id = $1 and p.group_name = 'league' and r.day = $2 and r.day >= coalesce(p.league_from_day, 1)
      order by r.rank nulls last, p.alias`,
    [cohort.id, day],
  );
  return {
    // The seed is revealed when the cohort ends; until then only its hash, so nobody can predict the simulated participants.
    cohort: {
      seq: cohort.seq, startDate: cohort.startDate, paramsVersion: cohort.paramsVersion, antiAttack: cohort.antiAttack,
      seedSha256: createHash('sha256').update(cohort.seed).digest('hex'), seed: cohort.closed ? cohort.seed : null,
    },
    params: cohortParams(cohort),
    day,
    pool: pool ? {
      yieldCents: Number(pool.yield_cents), adsCents: Number(pool.ads_cents), sponsorCents: Number(pool.sponsor_cents),
      carryInCents: Number(pool.carry_in_cents), totalCents: Number(pool.total_cents), distributedCents: Number(pool.distributed_cents),
      carryOutCents: Number(pool.carry_out_cents), epoch: pool.epoch === null ? null : Number(pool.epoch), merkleRoot: pool.merkle_root ?? null,
      publishTx: pool.publish_tx ?? null, quarter: pool.quarter ?? null,
    } : null,
    // The real leaves of the published tree (testnet accounts, never emails): anyone can rebuild the root.
    leaves: (await deps.db.query(
      `select c.leaf_index, c.account, c.amount_cents, c.tx_hash from claims c join participants p on p.id = c.participant_id
        where p.cohort_id = $1 and c.day = $2 and c.on_chain order by c.leaf_index`,
      [cohort.id, day],
    )).map(l => ({ index: Number(l.leaf_index), account: String(l.account), amountCents: Number(l.amount_cents), claimTx: l.tx_hash ?? null })),
    results: rows.map(r => ({
      alias: r.alias, simulated: Boolean(r.simulated), netCents: Number(r.net_cents), savingsCents: Number(r.savings_cents), complied: Boolean(r.complied),
      points: { constancy: Number(r.pts_constancy), improvement: Number(r.pts_improvement), streak: Number(r.pts_streak), total: Number(r.pts_total) },
      rank: r.rank === null ? null : Number(r.rank), tier: r.tier === null ? null : Number(r.tier), prizeCents: Number(r.prize_cents), emblems: r.emblems,
      quarter: r.quarter ?? null, stars: r.stars ?? null,
    })),
  };
}

function requireAdmin(deps: DemoDeps, email: string): void {
  if (!deps.adminEmails.map(e => e.toLowerCase()).includes(email.toLowerCase())) throw new DemoError(403, 'forbidden', 'No autorizado.');
}

/** Internal panel (SPEC.md, "Indicadores del panel"), filtered by cohort number and channel. */
export async function getAdminMetrics(deps: DemoDeps, email: string, filter: { cohort?: unknown; channel?: unknown } = {}): Promise<Record<string, unknown>> {
  requireAdmin(deps, email);
  const parsed: MetricsFilter = {};
  if (typeof filter.cohort === 'string' && /^\d+$/.test(filter.cohort)) parsed.cohort = Number(filter.cohort);
  if (typeof filter.channel === 'string' && filter.channel.trim()) parsed.channel = filter.channel.trim().slice(0, 100);
  const report = await computeMetrics(deps.db, deps.eventSalt, parsed);
  const pendingRuns = await deps.db.query("select count(*)::int as n from close_runs where status in ('running','failed')");
  // Testnet transactions waiting or given up (SPEC.md, "API": the panel shows the pending ones).
  const jobs = (await deps.db.query<{ pending: number; failed: number; oldest: string | null }>(
    `select count(*) filter (where status in ('pending','running'))::int as pending, count(*) filter (where status = 'failed')::int as failed,
            min(created_at) filter (where status in ('pending','running'))::text as oldest from chain_jobs`,
  ))[0];
  // Premio fundador: last amount announced, ads completed and who qualifies so far.
  const params = loadParams(CURRENT_PARAMS_VERSION);
  const required = params.founderPot?.requiredActiveDays ?? 0;
  const qualified = (await deps.db.query<{ n: number }>(
    `select count(*)::int as n from (
       select p.id from participants p join demo_profiles d on d.user_id = p.user_id and d.cohort_id = p.cohort_id
         left join movements a on a.participant_id = p.id and a.kind = 'deposit'
        where not p.excluded_from_prizes group by p.id having count(distinct a.day) >= $1) q`,
    [required],
  ))[0];
  const views = (await deps.db.query<{ n: number }>('select count(*)::int as n from ad_views where completed'))[0];
  return {
    ...report,
    founderPot: { ...(await latestFounderPot(deps.db)), totalViews: Number(views?.n ?? 0), qualified: Number(qualified?.n ?? 0), requiredActiveDays: required },
    closeRunsPendingOrFailed: Number(pendingRuns[0]?.n ?? 0),
    chainJobs: { pending: Number(jobs?.pending ?? 0), failed: Number(jobs?.failed ?? 0), oldestPendingAt: jobs?.oldest ?? null },
  };
}

/** product_events as CSV for analysis (SPEC.md, phase 4). */
export async function exportEventsCsv(deps: DemoDeps, email: string): Promise<string> {
  requireAdmin(deps, email);
  return eventsCsv(deps.db);
}

/**
 * "Borrar mis datos" (SPEC.md, "Privacidad"): removes the profile, the metric events and the
 * survey answers. The league results stay, anonymised (no user link), so the published
 * roots do not break. The user can start the demo again afterwards.
 */
export async function deleteMyData(deps: DemoDeps, userId: number): Promise<{ deleted: true }> {
  const profile = await getDemoProfile(deps.db, userId);
  if (!profile) throw new DemoError(404, 'no_demo', 'No tienes datos de la demo.');
  await deps.db.transaction(async tx => {
    await tx.query('delete from product_events where anon_id = $1', [anonId(deps.eventSalt, userId)]);
    await tx.query('delete from survey_answers where user_id = $1', [userId]);
    await tx.query('update participants set user_id = null where id = $1', [profile.participantId]);
    await tx.query('delete from demo_profiles where user_id = $1', [userId]);
  });
  return { deleted: true };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code: unknown }).code === '23505';
}
