// Testnet behind Postgres (SPEC.md, phase 6): every money operation is written to Postgres first
// and queues its testnet transaction in chain_jobs. The queue runs after each API response and
// from a cron; if testnet fails, the job is retried later and the demo goes on.
//
// One job = one transaction. Jobs of a lane run in order. A job stores the hash of what it sent
// before waiting, so after a crash it checks that hash instead of sending the transaction twice.

import { centsToUnits, decryptSecret, TX_TIMEOUT_SECONDS } from '@n0loss/stellar-client';
import type { ChainGateway } from '@n0loss/stellar-client';
import type { Db, Row } from './db.js';
import { cohortParams, getCohort } from './store.js';

export interface ChainDeps {
  gateway: ChainGateway;
  /** Key that encrypts the users' testnet secrets at rest (DEMO_KEY_ENCRYPTION_KEY). */
  encryptionKey: Buffer;
}

export type JobKind =
  | 'account_create' | 'account_trust' | 'mint' | 'burn' | 'vault_deposit' | 'vault_withdraw'
  | 'vault_deploy' | 'vault_seed_mint' | 'vault_seed'
  | 'close_mint_yield' | 'close_report_yield' | 'close_loss' | 'close_fund_mint' | 'close_fund' | 'close_publish' | 'close_done'
  | 'claim' | 'ttl_extend'
  | 'group_exit' | 'group_enter';

export interface NewJob {
  lane: string;
  kind: JobKind;
  payload: Record<string, unknown>;
  /** Idempotency: a second job with the same key is not created. */
  uniqueKey?: string;
}

/** Attempts before a job is left as failed (and shown in the panel). */
export const MAX_ATTEMPTS = 8;
/** A job left running longer than this (a crash) is picked up again. */
const STALE_RUNNING_MS = 5 * 60_000;
/** Seed deposit of each new vault, against the first-depositor attack (SPEC.md, "DemoVault"). */
export const SEED_DEPOSIT_CENTS = 100;
/** The control group's vault reports its pool share to this day of the epoch, which is never published. */
const UNSHARED_EPOCH_DAY = 0;
const EPOCH_DAYS = 100;

export const laneOfParticipant = (participantId: string): string => `p:${participantId}`;
export const laneOfCohort = (cohortId: string): string => `c:${cohortId}`;
export const epochOf = (cohortSeq: number, day: number): bigint => BigInt(cohortSeq * EPOCH_DAYS + day);

/** Not an error: what the job needs does not exist yet (a vault being deployed, a root not published). */
class NotReady extends Error {}

/**
 * Queues jobs, due from `now`: the clock of the operation that queues them (the demo's, which
 * tests move), not the database's, so the queue runs on the same clock as everything else.
 */
export async function enqueue(db: Db, jobs: NewJob[], now: Date): Promise<void> {
  for (const j of jobs) {
    await db.query(
      'insert into chain_jobs (lane, kind, payload, unique_key, not_before, created_at) values ($1, $2, $3, $4, $5, $5) on conflict (unique_key) do nothing',
      [j.lane, j.kind, JSON.stringify(j.payload), j.uniqueKey ?? null, now],
    );
  }
}

// ---------------------------------------------------------------- what the API and the keeper queue

/** A new participant: account, trustline to nEUR. */
export function accountJobs(participantId: string): NewJob[] {
  const lane = laneOfParticipant(participantId);
  return [
    { lane, kind: 'account_create', payload: { participantId }, uniqueKey: `account_create:${participantId}` },
    { lane, kind: 'account_trust', payload: { participantId }, uniqueKey: `account_trust:${participantId}` },
  ];
}

/** A new cohort: both vaults and their seed deposits. */
export function cohortJobs(cohortId: string): NewJob[] {
  const lane = laneOfCohort(cohortId);
  return (['league', 'control'] as const).flatMap(group => [
    { lane, kind: 'vault_deploy' as const, payload: { cohortId, group }, uniqueKey: `vault_deploy:${cohortId}:${group}` },
    { lane, kind: 'vault_seed_mint' as const, payload: { cohortId, group }, uniqueKey: `vault_seed_mint:${cohortId}:${group}` },
    { lane, kind: 'vault_seed' as const, payload: { cohortId, group }, uniqueKey: `vault_seed:${cohortId}:${group}` },
  ]);
}

/** A movement of the Cuenta or the Ahorro, mirrored on testnet. */
export function movementJob(participantId: string, movementId: string, kind: 'mint' | 'burn' | 'vault_deposit' | 'vault_withdraw', cents: number): NewJob {
  return { lane: laneOfParticipant(participantId), kind, payload: { participantId, movementId, cents }, uniqueKey: `movement:${movementId}` };
}

/** From the control vault to the league's: everything held there out, and the same value in. */
export function groupMoveJobs(participantId: string, cents: number): NewJob[] {
  const lane = laneOfParticipant(participantId);
  return [
    { lane, kind: 'group_exit', payload: { participantId, cents }, uniqueKey: `group_exit:${participantId}` },
    { lane, kind: 'group_enter', payload: { participantId, cents }, uniqueKey: `group_enter:${participantId}` },
  ];
}

/** Step 6 of the nightly close, in order (SPEC.md, "Cierre nocturno"). */
export function closeJobs(cohortId: string, day: number, lossDay: boolean, withRoot: boolean): NewJob[] {
  const lane = laneOfCohort(cohortId);
  const key = (k: string, g = ''): string => `${k}:${cohortId}:${String(day)}${g ? `:${g}` : ''}`;
  const jobs: NewJob[] = [];
  for (const group of ['league', 'control'] as const) {
    jobs.push({ lane, kind: 'close_mint_yield', payload: { cohortId, day, group }, uniqueKey: key('close_mint_yield', group) });
    jobs.push({ lane, kind: 'close_report_yield', payload: { cohortId, day, group }, uniqueKey: key('close_report_yield', group) });
    if (lossDay) jobs.push({ lane, kind: 'close_loss', payload: { cohortId, day, group }, uniqueKey: key('close_loss', group) });
  }
  if (withRoot) {
    jobs.push({ lane, kind: 'close_fund_mint', payload: { cohortId, day }, uniqueKey: key('close_fund_mint') });
    jobs.push({ lane, kind: 'close_fund', payload: { cohortId, day }, uniqueKey: key('close_fund') });
    jobs.push({ lane, kind: 'close_publish', payload: { cohortId, day }, uniqueKey: key('close_publish') });
  }
  jobs.push({ lane, kind: 'close_done', payload: { cohortId, day }, uniqueKey: key('close_done') });
  return jobs;
}

export function claimJob(participantId: string, day: number): NewJob {
  return { lane: laneOfParticipant(participantId), kind: 'claim', payload: { participantId, day }, uniqueKey: `claim:${participantId}:${String(day)}` };
}

/** Nightly: extend the life of the contracts of the open cohorts. */
export function ttlJob(date: string, contracts: string[]): NewJob {
  return { lane: 'keeper', kind: 'ttl_extend', payload: { contracts }, uniqueKey: `ttl:${date}` };
}

// ---------------------------------------------------------------- the queue

interface Job {
  id: string;
  lane: string;
  kind: JobKind;
  payload: Record<string, unknown>;
  attempts: number;
  txHash: string | null;
  submittedAt: Date | null;
}

const toJob = (r: Row): Job => ({
  id: String(r.id), lane: String(r.lane), kind: String(r.kind) as JobKind, payload: (r.payload ?? {}) as Record<string, unknown>,
  attempts: Number(r.attempts), txHash: r.tx_hash === null || r.tx_hash === undefined ? null : String(r.tx_hash),
  submittedAt: r.submitted_at ? new Date(String(r.submitted_at)) : null,
});

/** Takes the next runnable job: pending, due, and the first not done of its lane. */
async function takeJob(db: Db, now: Date): Promise<Job | null> {
  return db.transaction(async tx => {
    const rows = await tx.query(
      `select j.* from chain_jobs j
        where j.status = 'pending' and j.not_before <= $1
          and not exists (select 1 from chain_jobs k where k.lane = j.lane and k.id < j.id and k.status <> 'done')
        order by j.id limit 1 for update skip locked`,
      [now],
    );
    const row = rows[0];
    if (!row) return null;
    await tx.query("update chain_jobs set status = 'running', attempts = attempts + 1, started_at = $2 where id = $1", [row.id, now]);
    return { ...toJob(row), attempts: Number(row.attempts) + 1 };
  });
}

export interface QueueReport {
  done: number;
  retried: number;
  failed: number;
  deferred: number;
}

/**
 * Runs due jobs until none is left, `maxJobs` ran or `budgetMs` passed. Safe to run from
 * several places at once: each job is taken by one runner.
 */
export async function processChainJobs(db: Db, chain: ChainDeps, options: { now?: () => Date; budgetMs?: number; maxJobs?: number } = {}): Promise<QueueReport> {
  const now = options.now ?? (() => new Date());
  const started = Date.now();
  const report: QueueReport = { done: 0, retried: 0, failed: 0, deferred: 0 };
  await db.query("update chain_jobs set status = 'pending' where status = 'running' and started_at < $1", [new Date(now().getTime() - STALE_RUNNING_MS)]);
  for (let n = 0; n < (options.maxJobs ?? 50) && Date.now() - started < (options.budgetMs ?? 20_000); n += 1) {
    const job = await takeJob(db, now());
    if (!job) break;
    const outcome = await runJob(db, chain, job, now);
    report[outcome] += 1;
  }
  return report;
}

async function runJob(db: Db, chain: ChainDeps, job: Job, now: () => Date): Promise<keyof QueueReport> {
  const onSubmitted = async (hash: string): Promise<void> => {
    await db.query('update chain_jobs set tx_hash = $2, submitted_at = $3 where id = $1', [job.id, hash, now()]);
  };
  try {
    // Resuming: what was sent before decides whether to send again.
    if (job.txHash) {
      const state = await chain.gateway.txState(job.txHash);
      const age = now().getTime() - (job.submittedAt?.getTime() ?? 0);
      if (state === 'success' && job.kind !== 'vault_deploy') {
        await afterSuccess(db, job, job.txHash, null);
        await markDone(db, job, now);
        return 'done';
      }
      if (state === 'pending' || (state === 'missing' && age < (TX_TIMEOUT_SECONDS + 30) * 1000)) {
        await db.query("update chain_jobs set status = 'pending', attempts = attempts - 1, not_before = $2 where id = $1", [job.id, new Date(now().getTime() + 30_000)]);
        return 'deferred';
      }
      await db.query('update chain_jobs set tx_hash = null, submitted_at = null where id = $1', [job.id]);
    }
    const { hash, result } = await execute(db, chain, job, onSubmitted, now);
    await afterSuccess(db, job, hash, result);
    await markDone(db, job, now);
    return 'done';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof NotReady) {
      await db.query("update chain_jobs set status = 'pending', attempts = attempts - 1, last_error = $2, not_before = $3, tx_hash = null where id = $1", [job.id, message, new Date(now().getTime() + 60_000)]);
      return 'deferred';
    }
    if (job.attempts >= MAX_ATTEMPTS) {
      await db.query("update chain_jobs set status = 'failed', last_error = $2 where id = $1", [job.id, message]);
      return 'failed';
    }
    const backoffMs = Math.min(60, 2 ** job.attempts) * 60_000;
    await db.query("update chain_jobs set status = 'pending', last_error = $2, not_before = $3, tx_hash = null, submitted_at = null where id = $1", [job.id, message, new Date(now().getTime() + backoffMs)]);
    return 'retried';
  }
}

async function markDone(db: Db, job: Job, now: () => Date): Promise<void> {
  await db.query("update chain_jobs set status = 'done', done_at = $2, last_error = null where id = $1", [job.id, now()]);
}

// ---------------------------------------------------------------- what each job does

const str = (v: unknown): string => String(v);
const num = (v: unknown): number => Number(v);

async function participantKey(db: Db, chain: ChainDeps, participantId: string): Promise<{ secret: string; account: string; cohortId: string; group: string }> {
  const rows = await db.query(
    `select d.stellar_secret_enc, d.stellar_account, p.cohort_id, p.group_name from participants p
       join demo_profiles d on d.user_id = p.user_id and d.cohort_id = p.cohort_id where p.id = $1`,
    [participantId],
  );
  const r = rows[0];
  if (!r?.stellar_secret_enc || !r.stellar_account) throw new Error('The participant has no testnet account (deleted data?)');
  return { secret: decryptSecret(r.stellar_secret_enc as Uint8Array, chain.encryptionKey), account: str(r.stellar_account), cohortId: str(r.cohort_id), group: str(r.group_name) };
}

async function vaultOf(db: Db, cohortId: string, group: string): Promise<string> {
  const rows = await db.query('select vault_contract, control_vault_contract from cohorts where id = $1', [cohortId]);
  const v = group === 'control' ? rows[0]?.control_vault_contract : rows[0]?.vault_contract;
  if (!v) throw new NotReady(`The ${group} vault of the cohort is not deployed yet`);
  return str(v);
}

async function cohortOrThrow(db: Db, cohortId: string) {
  const cohort = await getCohort(db, cohortId);
  if (!cohort) throw new Error(`No cohort ${cohortId}`);
  return cohort;
}

/** Units of the leaves of a closed day: what LeaguePool must hold for the epoch. */
async function leavesTotalUnits(db: Db, cohortId: string, day: number): Promise<bigint> {
  const rows = await db.query(
    `select coalesce(sum(c.amount_cents), 0)::bigint as cents from claims c join participants p on p.id = c.participant_id
      where p.cohort_id = $1 and c.day = $2 and c.on_chain`,
    [cohortId, day],
  );
  return centsToUnits(num(rows[0]?.cents));
}

async function execute(db: Db, chain: ChainDeps, job: Job, onSubmitted: (hash: string) => Promise<void>, now: () => Date = () => new Date()): Promise<{ hash: string; result: unknown }> {
  const g = chain.gateway;
  const p = job.payload;
  const one = async (hash: Promise<string>): Promise<{ hash: string; result: unknown }> => ({ hash: await hash, result: null });
  switch (job.kind) {
    case 'account_create':
      return one(g.createAccount((await participantKey(db, chain, str(p.participantId))).secret, onSubmitted));
    case 'account_trust':
      return one(g.trustNeur((await participantKey(db, chain, str(p.participantId))).secret, onSubmitted));
    case 'mint':
      return one(g.mint((await participantKey(db, chain, str(p.participantId))).account, centsToUnits(num(p.cents)), onSubmitted));
    case 'burn':
      return one(g.burn((await participantKey(db, chain, str(p.participantId))).secret, centsToUnits(num(p.cents)), onSubmitted));
    case 'vault_deposit':
    case 'vault_withdraw': {
      const k = await participantKey(db, chain, str(p.participantId));
      // A movement queued before changing group says which vault it belongs to.
      const vault = await vaultOf(db, k.cohortId, p.group === undefined ? k.group : str(p.group));
      const units = centsToUnits(num(p.cents));
      return one(job.kind === 'vault_deposit' ? g.deposit(k.secret, vault, units, onSubmitted) : g.withdraw(k.secret, vault, units, onSubmitted));
    }
    case 'group_exit': {
      const k = await participantKey(db, chain, str(p.participantId));
      // One cent more than the value, so rounding leaves nothing behind: it never takes more than what is held.
      return one(g.withdraw(k.secret, await vaultOf(db, k.cohortId, 'control'), centsToUnits(num(p.cents) + 1), onSubmitted));
    }
    case 'group_enter': {
      const k = await participantKey(db, chain, str(p.participantId));
      return one(g.deposit(k.secret, await vaultOf(db, k.cohortId, 'league'), centsToUnits(num(p.cents)), onSubmitted));
    }
    case 'vault_deploy': {
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const params = cohortParams(cohort);
      const deployed = await g.deployVault({
        poolBps: params.yield.splitPoolBps, treasuryBps: params.yield.splitTreasuryBps,
        capAccountUnits: centsToUnits(params.caps.perAccountCents), capTotalUnits: centsToUnits(params.caps.vaultTotalCents),
      }, onSubmitted);
      return { hash: deployed.hash, result: deployed.contractId };
    }
    case 'vault_seed_mint':
      await vaultOf(db, str(p.cohortId), str(p.group));
      return one(g.mint(g.keeperAccount, centsToUnits(SEED_DEPOSIT_CENTS), onSubmitted));
    case 'vault_seed':
      return one(g.seedDeposit(await vaultOf(db, str(p.cohortId), str(p.group)), centsToUnits(SEED_DEPOSIT_CENTS), onSubmitted));
    case 'close_mint_yield': {
      // The month's gross yield on what the contract holds: assets × invested × annual rate / 12.
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const params = cohortParams(cohort);
      const vault = await vaultOf(db, cohort.id, str(p.group));
      const assets = await g.vaultTotalAssets(vault);
      const gross = (assets * BigInt(params.yield.investedBps) * BigInt(params.yield.annualBps)) / (10_000n * 10_000n * 12n);
      if (gross <= 0n) return { hash: '', result: null };
      return one(g.mint(vault, gross, onSubmitted));
    }
    case 'close_report_yield': {
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const vault = await vaultOf(db, cohort.id, str(p.group));
      const day = str(p.group) === 'control' ? UNSHARED_EPOCH_DAY : num(p.day);
      return one(g.reportYield(vault, epochOf(cohort.seq, day), onSubmitted));
    }
    case 'close_loss': {
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const params = cohortParams(cohort);
      const bps = params.events.shocks.find(s => s.type === 'vault_loss' && s.day === num(p.day))?.bps ?? 0;
      return one(g.simulateLoss(await vaultOf(db, cohort.id, str(p.group)), bps, onSubmitted));
    }
    case 'close_fund_mint': {
      // The keeper tops LeaguePool up to the epoch's leaves: ads, sponsor and the simulated share.
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const epoch = epochOf(cohort.seq, num(p.day));
      const needed = (await leavesTotalUnits(db, cohort.id, num(p.day))) - (await g.epochInfo(epoch)).fundedUnits;
      await db.query("update chain_jobs set payload = payload || jsonb_build_object('units', $2::text) where unique_key = $1", [`close_fund:${cohort.id}:${String(num(p.day))}`, (needed > 0n ? needed : 0n).toString()]);
      if (needed <= 0n) return { hash: '', result: null };
      return one(g.mint(g.keeperAccount, needed, onSubmitted));
    }
    case 'close_fund': {
      const units = BigInt(str(p.units ?? '0'));
      if (units <= 0n) return { hash: '', result: null };
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      return one(g.fundPool(epochOf(cohort.seq, num(p.day)), units, onSubmitted));
    }
    case 'close_publish': {
      const cohort = await cohortOrThrow(db, str(p.cohortId));
      const params = cohortParams(cohort);
      const pool = (await db.query("select merkle_root from pools where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, num(p.day)]))[0];
      if (!pool?.merkle_root) return { hash: '', result: null };
      // The queue's clock, not the machine's, so the claim window follows the injected time.
      const expiresAt = Math.floor(now().getTime() / 1000) + params.prizes.claimWindowDays * 86_400;
      return one(g.publishRoot(epochOf(cohort.seq, num(p.day)), str(pool.merkle_root), await leavesTotalUnits(db, cohort.id, num(p.day)), expiresAt, onSubmitted));
    }
    case 'close_done':
      return { hash: '', result: null };
    case 'claim': {
      const k = await participantKey(db, chain, str(p.participantId));
      const cohort = await cohortOrThrow(db, k.cohortId);
      const c = (await db.query('select amount_cents, leaf_index, proof from claims where participant_id = $1 and day = $2', [str(p.participantId), num(p.day)]))[0];
      if (!c) throw new Error('No claim');
      const published = (await db.query("select publish_tx from pools where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, num(p.day)]))[0];
      if (!published?.publish_tx) throw new NotReady('The root of that day is not published yet');
      return one(g.claim(epochOf(cohort.seq, num(p.day)), num(c.leaf_index), k.account, centsToUnits(num(c.amount_cents)), (c.proof as string[] | null) ?? [], onSubmitted));
    }
    case 'ttl_extend': {
      const contracts = (p.contracts as string[] | undefined) ?? [];
      if (contracts.length === 0) return { hash: '', result: null };
      return one(g.extendTtl(contracts, onSubmitted));
    }
  }
}

/** Records the result of a job where the rest of the demo reads it. */
async function afterSuccess(db: Db, job: Job, hash: string, result: unknown): Promise<void> {
  const p = job.payload;
  if (hash) await db.query('update chain_jobs set tx_hash = $2 where id = $1', [job.id, hash]);
  switch (job.kind) {
    case 'mint':
    case 'burn':
    case 'vault_deposit':
    case 'vault_withdraw':
      if (hash) await db.query('update movements set tx_hash = $2 where id = $1', [str(p.movementId), hash]);
      return;
    case 'vault_deploy':
      await db.query(`update cohorts set ${str(p.group) === 'control' ? 'control_vault_contract' : 'vault_contract'} = $2 where id = $1`, [str(p.cohortId), str(result)]);
      return;
    case 'close_publish':
      if (hash) await db.query("update pools set publish_tx = $3 where cohort_id = $1 and group_name = 'league' and day = $2", [str(p.cohortId), num(p.day), hash]);
      return;
    case 'claim':
      if (hash) await db.query('update claims set tx_hash = $3 where participant_id = $1 and day = $2', [str(p.participantId), num(p.day), hash]);
      return;
    case 'close_done': {
      // Step 7: chain_done with the hashes of this close.
      const hashes = await db.query(
        "select kind, tx_hash from chain_jobs where lane = $1 and unique_key ~ $2 and tx_hash is not null and tx_hash <> '' order by id",
        [job.lane, `^close_[a-z_]+:${str(p.cohortId)}:${String(num(p.day))}(:|$)`],
      );
      await db.query("update close_runs set status = 'chain_done', chain_txs = $3 where cohort_id = $1 and day = $2", [
        str(p.cohortId), num(p.day), JSON.stringify(hashes.map(h => ({ kind: h.kind, tx: h.tx_hash }))),
      ]);
      return;
    }
    default:
      return;
  }
}
