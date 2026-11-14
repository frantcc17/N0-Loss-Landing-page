// Phase 6 acceptance (SPEC.md): one full cycle recorded on Stellar testnet with a local database
// (PGlite): start, payroll, deposit, nightly close with its root, prize claim and withdrawal,
// with the hashes printed as explorer links.
//
//   pnpm --filter @n0loss/keeper testnet-cycle
//
// Secrets come from the secrets file of deploy:testnet (~/.n0loss/testnet.env, or
// N0LOSS_SECRETS_FILE) and public addresses from contracts/.env.testnet. Nothing is written
// to the repository. Testnet only.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURRENT_PARAMS_VERSION, addDays, assignGroup, claimPayroll, claimPrize, getDemoProfile, loadParams, localDate, localMidnight, makeDeposit,
  makeWithdrawal, processChainJobs, startDemo,
} from '@n0loss/api/demo';
import type { ChainDeps, DemoDeps } from '@n0loss/api/demo';
import { SorobanGateway, testnetConfigFromEnv } from '@n0loss/stellar-client';
import { runNightlyClose } from './close.js';
import { createAccounts, createTestDatabase } from './simulate.js';

const EXPLORER = 'https://stellar.expert/explorer/testnet';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) throw new Error(`Missing ${path}: run pnpm --filter @n0loss/stellar-client deploy:testnet first`);
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m?.[1]) out[m[1]] = m[2] ?? '';
  }
  return out;
}

async function main(): Promise<void> {
  const secrets = readEnvFile(process.env.N0LOSS_SECRETS_FILE ?? join(homedir(), '.n0loss', 'testnet.env'));
  const publicEnv = readEnvFile(join(repo, 'contracts', '.env.testnet'));
  const env = { ...publicEnv, ...secrets, ...process.env };
  const gateway = new SorobanGateway(testnetConfigFromEnv(env));
  const chain: ChainDeps = { gateway, encryptionKey: randomBytes(32) };

  const db = await createTestDatabase();
  const [userId = 0] = await createAccounts(db, 1);
  const params = loadParams(CURRENT_PARAMS_VERSION);
  let seed = 1;
  while (assignGroup(String(seed), userId, params) !== 'league') seed += 1;
  const today = localDate(new Date(), params.demo.timezone);
  let now = new Date(localMidnight(today, params.demo.timezone).getTime() + 10 * 3_600_000);
  const deps: DemoDeps = { db, now: () => now, eventSalt: 'testnet-cycle', adminEmails: [], newSeed: () => String(seed), chain };
  const drain = async (label: string): Promise<void> => {
    for (let pass = 0; pass < 20; pass += 1) {
      const report = await processChainJobs(db, chain, { now: () => new Date(Math.max(now.getTime(), Date.now())), budgetMs: 120_000, maxJobs: 100 });
      const left = await db.query<{ n: number }>("select count(*)::int as n from chain_jobs where status in ('pending','running')");
      const failed = await db.query<{ kind: string; last_error: string }>("select kind, last_error from chain_jobs where status = 'failed' or (status = 'pending' and last_error is not null)");
      console.log(`  ${label}: ${JSON.stringify(report)}, pending ${String(left[0]?.n)}`);
      for (const f of failed) console.log(`    ! ${f.kind}: ${f.last_error}`);
      if (Number(left[0]?.n) === 0) return;
      if (report.done === 0) {
        // Waiting on something deferred (a vault, a root): give testnet a moment.
        await new Promise(r => setTimeout(r, 15_000));
        await db.query("update chain_jobs set not_before = now() where status = 'pending'");
      }
    }
    throw new Error(`${label}: the queue did not finish`);
  };

  console.log('1. Start the demo: custodied account and the cohort vaults');
  await startDemo(deps, userId, { objectiveCents: 3000, consentMetrics: false });
  await drain('account and vaults');
  const account = (await getDemoProfile(db, userId))?.stellarAccount ?? '';
  console.log(`   account ${EXPLORER}/account/${account}`);

  console.log('2. Payroll and deposit');
  await claimPayroll(deps, userId);
  now = new Date(now.getTime() + 60_000);
  await makeDeposit(deps, userId, 6000);
  await drain('payroll and deposit');

  console.log('3. Nightly close of day 1 on testnet');
  now = new Date(localMidnight(addDays(today, 1), params.demo.timezone).getTime() + 5 * 60_000);
  await runNightlyClose(db, now, { chain: true });
  await drain('close');
  const close = (await db.query<{ status: string; chain_txs: { kind: string; tx: string }[] }>('select status, chain_txs from close_runs where day = 1'))[0];
  console.log(`   close_runs: ${close?.status ?? '?'}`);

  console.log('4. Claim the prize');
  const claim = (await db.query<{ amount_cents: number }>('select amount_cents from claims'))[0];
  if (claim) {
    now = new Date(now.getTime() + 10 * 3_600_000);
    await claimPrize(deps, userId, 1);
    await drain('claim');
  } else {
    console.log('   no prize for the real participant this time');
  }

  console.log('5. Withdraw');
  await claimPayroll(deps, userId);
  await makeWithdrawal(deps, userId, 2000, 'Ciclo de prueba en testnet');
  await drain('withdrawal');

  const cohort = (await db.query<{ seq: number; vault_contract: string; control_vault_contract: string }>('select seq, vault_contract, control_vault_contract from cohorts'))[0];
  const pool = (await db.query<{ merkle_root: string | null; publish_tx: string | null }>("select merkle_root, publish_tx from pools where group_name = 'league' and day = 1"))[0];
  const onChain = await gateway.epochInfo(BigInt((cohort?.seq ?? 0) * 100 + 1));
  console.log('\nResult');
  console.log(`  league vault   ${EXPLORER}/contract/${cohort?.vault_contract ?? ''}`);
  console.log(`  control vault  ${EXPLORER}/contract/${cohort?.control_vault_contract ?? ''}`);
  console.log(`  root in Postgres ${pool?.merkle_root ?? '-'} / on LeaguePool ${onChain.root ?? '-'} → ${pool?.merkle_root && pool.merkle_root === onChain.root ? 'same' : 'DIFFERENT'}`);
  const txs = await db.query<{ kind: string; tx_hash: string }>("select kind, tx_hash from chain_jobs where tx_hash is not null and tx_hash <> '' order by id");
  for (const t of txs) console.log(`  ${t.kind.padEnd(18)} ${EXPLORER}/tx/${t.tx_hash}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
