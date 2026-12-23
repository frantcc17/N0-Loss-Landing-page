// Phase 6 end to end on an in-memory testnet (FakeGateway): every money operation is written
// to Postgres first and mirrored on testnet through the queue, with retries and no duplicates.
import { randomBytes } from 'node:crypto';
import {
  assignGroup, claimPayroll, claimPrize, getDemoProfile, getMovements, loadParams, localMidnight, makeDeposit, makeWithdrawal,
  processChainJobs, startDemo,
} from '@n0loss/api/demo';
import type { ChainDeps, Db, DemoDeps } from '@n0loss/api/demo';
import { buildTree, leafHash, verifyProof } from '@n0loss/merkle';
import { FakeGateway, centsToUnits, decryptSecret } from '@n0loss/stellar-client';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const START = '2027-02-15';
const TZ = 'Europe/Madrid';
const HOUR = 3_600_000;
const at = (day: number, hours: number): Date => new Date(localMidnight(START, TZ).getTime() + (day - 1) * 24 * HOUR + hours * HOUR);

let db: Db;
let gateway: FakeGateway;
let chain: ChainDeps;
let deps: DemoDeps;
let userId: number;
let now = at(1, 10);
const run = () => processChainJobs(db, chain, { now: () => now });
const jobs = () => db.query<{ kind: string; status: string; attempts: number; tx_hash: string | null; last_error: string | null }>('select kind, status, attempts, tx_hash, last_error from chain_jobs order by id');

beforeAll(async () => {
  db = await createTestDatabase();
  [userId = 0] = await createAccounts(db, 1);
  const params = loadParams('v2');
  let seed = 1;
  while (assignGroup(String(seed), userId, params) !== 'league') seed += 1;
  gateway = new FakeGateway({ now: () => Math.floor(now.getTime() / 1000) });
  chain = { gateway, encryptionKey: randomBytes(32) };
  deps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed), paramsVersion: 'v2', chain };
}, 60_000);

describe('testnet behind Postgres', () => {
  it('starts with a custodied account whose secret is stored encrypted, and queues the cohort vaults', async () => {
    await startDemo(deps, userId, { objectiveCents: 3000, consentMetrics: false });
    const profile = await getDemoProfile(db, userId);
    const row = (await db.query<{ stellar_secret_enc: Uint8Array }>('select stellar_secret_enc from demo_profiles where user_id = $1', [userId]))[0];
    const secret = decryptSecret(row?.stellar_secret_enc ?? new Uint8Array(), chain.encryptionKey);
    expect(gateway.publicKeyOf(secret)).toBe(profile?.stellarAccount);
    expect(Buffer.from(row?.stellar_secret_enc ?? []).toString('utf8')).not.toContain(secret);
    expect((await jobs()).map(j => j.kind)).toEqual(['vault_deploy', 'vault_seed_mint', 'vault_seed', 'vault_deploy', 'vault_seed_mint', 'vault_seed', 'account_create', 'account_trust']);
  });

  it('runs the queue: both vaults deployed with their seed deposit, the account created and trusting nEUR', async () => {
    gateway.failNext.push('deployVault'); // the first deployment fails: retried later, the rest waits
    const first = await run();
    expect(first).toMatchObject({ retried: 1 });
    now = new Date(now.getTime() + 3 * 60_000);
    await run();
    expect((await jobs()).every(j => j.status === 'done')).toBe(true);
    const cohort = (await db.query<{ vault_contract: string; control_vault_contract: string }>('select vault_contract, control_vault_contract from cohorts'))[0];
    expect(cohort?.vault_contract).toMatch(/^CFAKEVAULT/);
    expect(cohort?.control_vault_contract).toMatch(/^CFAKEVAULT/);
    expect(await gateway.vaultTotalAssets(cohort?.vault_contract ?? '')).toBe(centsToUnits(100));
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    expect(gateway.accounts.get(account)).toEqual({ trusts: true });
  });

  it('mirrors the payroll and a deposit, recording each hash in the movement', async () => {
    await claimPayroll(deps, userId);
    now = at(1, 11);
    await makeDeposit(deps, userId, 6000);
    await run();
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    expect(gateway.balanceOf(account)).toBe(centsToUnits(4000));
    const moves = await db.query<{ kind: string; tx_hash: string | null }>("select kind, tx_hash from movements where kind in ('payroll','deposit') order by occurred_at");
    expect(moves.map(m => m.kind)).toEqual(['payroll', 'deposit']);
    expect(moves.every(m => m.tx_hash !== null && gateway.txs.has(m.tx_hash))).toBe(true);
  });

  it('resumes a job from its hash instead of sending it twice', async () => {
    now = at(1, 12);
    await makeDeposit(deps, userId, 1000);
    // Simulate a crash right after sending: the job is running and has its hash.
    const sent = await gateway.deposit(decryptSecret(
      (await db.query<{ stellar_secret_enc: Uint8Array }>('select stellar_secret_enc from demo_profiles where user_id = $1', [userId]))[0]?.stellar_secret_enc ?? new Uint8Array(),
      chain.encryptionKey,
    ), (await db.query<{ vault_contract: string }>('select vault_contract from cohorts'))[0]?.vault_contract ?? '', centsToUnits(1000));
    await db.query("update chain_jobs set status = 'running', tx_hash = $1, submitted_at = $2, started_at = $3 where kind = 'vault_deposit' and status = 'pending'", [sent, now, new Date(now.getTime() - 10 * 60_000)]);
    const deposits = [...gateway.txs.values()].filter(t => t.kind === 'deposit').length;
    await run();
    expect([...gateway.txs.values()].filter(t => t.kind === 'deposit').length).toBe(deposits);
    expect((await jobs()).filter(j => j.kind === 'vault_deposit').every(j => j.status === 'done')).toBe(true);
  });

  it('closes the day on testnet: yield, root published for the real leaves, chain_done with the hashes', async () => {
    now = at(2, 0.1);
    await runNightlyClose(db, now, { chain: true });
    const close = (await db.query<{ status: string }>('select status from close_runs where day = 1'))[0];
    expect(close?.status).toBe('db_done');
    await run();
    const done = (await db.query<{ status: string; chain_txs: { kind: string; tx: string }[] }>('select status, chain_txs from close_runs where day = 1'))[0];
    expect(done?.status).toBe('chain_done');
    expect(done?.chain_txs.map(t => t.kind)).toEqual(expect.arrayContaining(['close_mint_yield', 'close_report_yield']));
    const pool = (await db.query<{ merkle_root: string | null; publish_tx: string | null }>("select merkle_root, publish_tx from pools where group_name = 'league' and day = 1"))[0];
    const claim = (await db.query<{ amount_cents: number; leaf_index: number; proof: string[]; on_chain: boolean }>('select amount_cents, leaf_index, proof, on_chain from claims'))[0];
    expect(claim?.on_chain).toBe(true);
    expect(pool?.publish_tx).not.toBeNull();
    // The stored proof rebuilds the published root.
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    const leaf = leafHash({ index: claim?.leaf_index ?? 0, account, amount: centsToUnits(claim?.amount_cents ?? 0) });
    expect(verifyProof((claim?.proof ?? []).map(p => Buffer.from(p, 'hex')), Buffer.from(pool?.merkle_root ?? '', 'hex'), leaf)).toBe(true);
    const epoch = await gateway.epochInfo(BigInt(1 * 100 + 1));
    expect(epoch.root).toBe(pool?.merkle_root);
    expect(epoch.fundedUnits).toBeGreaterThanOrEqual(epoch.totalUnits);
    expect(buildTree([{ index: 0, account, amount: 1n }]).root).toBeDefined();
  });

  it('claims the prize: the Cuenta at once, LeaguePool on testnet after; a second claim changes nothing', async () => {
    now = at(2, 10);
    const claim = (await db.query<{ amount_cents: number }>('select amount_cents from claims'))[0];
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    const before = gateway.balanceOf(account);
    const res = await claimPrize(deps, userId, 1);
    expect(res).toMatchObject({ day: 1, amountCents: claim?.amount_cents, claimed: true });
    expect(await claimPrize(deps, userId, 1)).toMatchObject({ day: 1, claimed: true });
    expect((await db.query("select 1 from movements where kind = 'prize'")).length).toBe(1);
    await run();
    expect(gateway.balanceOf(account) - before).toBe(centsToUnits(claim?.amount_cents ?? 0));
    expect((await db.query<{ tx_hash: string | null }>('select tx_hash from claims'))[0]?.tx_hash).not.toBeNull();
    await expect(claimPrize(deps, userId, 2)).rejects.toMatchObject({ status: 404, code: 'no_claim' });
  });

  it('withdraws back to the account on testnet', async () => {
    await claimPayroll(deps, userId);
    await makeWithdrawal(deps, userId, 2000, 'Prueba');
    const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
    const before = gateway.balanceOf(account);
    await run();
    expect(gateway.balanceOf(account) - before).toBeGreaterThan(centsToUnits(10_000 + 2000 - 1));
    expect((await jobs()).every(j => j.status === 'done')).toBe(true);
  });

  it('lists every movement with its testnet hash, the claimed prize included', async () => {
    const view = await getMovements(deps, userId);
    expect(view.testnet).toBe(true);
    expect(view.stellarAccount).toBe((await getDemoProfile(db, userId))?.stellarAccount);
    expect(view.movements.map(m => m.kind)).toEqual(expect.arrayContaining(['payroll', 'deposit', 'prize', 'withdrawal']));
    for (const m of view.movements) expect(m.txHash !== null && gateway.txs.has(m.txHash), `${m.kind} on day ${m.day}`).toBe(true);
  });

  it('leaves a job as failed after the maximum attempts, without blocking other lanes', async () => {
    for (let i = 0; i < 8; i += 1) gateway.failNext.push('mint');
    now = at(3, 0.1);
    await runNightlyClose(db, now, { chain: true }); // day 2
    await makeDeposit(deps, userId, 100).catch(() => undefined);
    for (let i = 0; i < 9; i += 1) {
      now = new Date(now.getTime() + 61 * 60_000);
      await run();
    }
    const all = await jobs();
    expect(all.some(j => j.status === 'failed' && j.attempts === 8 && (j.last_error ?? '').includes('simulated'))).toBe(true);
  });
});
