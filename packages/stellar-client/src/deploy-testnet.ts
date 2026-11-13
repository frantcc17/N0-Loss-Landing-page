// Deploys the demo contracts to Stellar TESTNET (SPEC.md, "Despliegue en testnet"):
//   pnpm --filter @n0loss/stellar-client deploy:testnet [--wasm-dir <dir>]
//
// 1. Admin, keeper, issuer and treasury accounts, funded with friendbot.
// 2. nEUR issued by the issuer and its Stellar Asset Contract; keeper and treasury trust it.
// 3. LeaguePool deployed (admin, nEUR); DemoVault wasm uploaded for the keeper to deploy one
//    vault per cohort.
//
// The wasm files come from the CI artifact "contracts-wasm" (or a local cargo build):
//   gh run download <run-id> -n contracts-wasm -D contracts/target/wasm32v1-none/release
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Address, Asset, BASE_FEE, Networks, Operation, TransactionBuilder, rpc, scValToNative, xdr, type Keypair } from '@stellar/stellar-sdk';
import {
  NEUR_CODE,
  ROLES,
  TESTNET_FRIENDBOT_URL,
  TESTNET_RPC_URL,
  isInside,
  parseEnvFile,
  publicEnvFile,
  readmeWithAddresses,
  resolveKeys,
  secretsFile,
  type Deployment,
} from './deploy.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const server = new rpc.Server(TESTNET_RPC_URL);
const passphrase = Networks.TESTNET;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function exists(address: string): Promise<boolean> {
  try {
    await server.getAccount(address);
    return true;
  } catch {
    return false;
  }
}

/** Builds, signs and submits one operation; Soroban operations are simulated first. */
async function submit(source: Keypair, operation: xdr.Operation, soroban: boolean): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  const account = await server.getAccount(source.publicKey());
  let tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase }).addOperation(operation).setTimeout(120).build();
  if (soroban) tx = await server.prepareTransaction(tx);
  tx.sign(source);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
    throw new Error(`Transaction rejected (${sent.status}): ${sent.errorResult?.toXDR('base64') ?? 'no detail'}`);
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${sent.hash} ended as ${result.status}`);
  return result;
}

async function contractExists(contractId: string): Promise<boolean> {
  try {
    await server.getContractData(contractId, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const secretsPath = resolve(process.env['N0LOSS_SECRETS_FILE'] ?? join(homedir(), '.n0loss', 'testnet.env'));
  if (isInside(repoRoot, secretsPath)) throw new Error(`The secrets file must be outside the repository: ${secretsPath}`);
  const wasmDir = resolve(argument('--wasm-dir') ?? join(repoRoot, 'contracts/target/wasm32v1-none/release'));
  const [poolWasm, vaultWasm] = await Promise.all(['league_pool.wasm', 'demo_vault.wasm'].map(f => readFile(join(wasmDir, f))));
  if (poolWasm === undefined || vaultWasm === undefined) throw new Error('Missing wasm files');

  // 1. Keys and accounts.
  const stored = existsSync(secretsPath) ? parseEnvFile(await readFile(secretsPath, 'utf8')) : new Map<string, string>();
  const { keys, created } = resolveKeys(process.env, stored);
  if (created.length > 0) {
    await mkdir(dirname(secretsPath), { recursive: true });
    await writeFile(secretsPath, secretsFile(keys), { mode: 0o600 });
    await chmod(secretsPath, 0o600);
    console.log(`New keys for ${created.join(', ')} saved in ${secretsPath} (outside the repository).`);
  }
  for (const role of ROLES) {
    const address = keys[role].publicKey();
    if (!(await exists(address))) {
      await server.requestAirdrop(address, TESTNET_FRIENDBOT_URL);
      console.log(`Funded ${role} with friendbot`);
    }
    console.log(`${role.padEnd(8)} ${address}`);
  }

  // 2. nEUR and its asset contract; trustlines for the accounts that hold it.
  const neur = new Asset(NEUR_CODE, keys.issuer.publicKey());
  const neurContractId = neur.contractId(passphrase);
  if (!(await contractExists(neurContractId))) {
    await submit(keys.issuer, Operation.createStellarAssetContract({ asset: neur }), true);
    console.log('Deployed the nEUR asset contract');
  }
  for (const role of ['keeper', 'treasury'] as const) {
    await submit(keys[role], Operation.changeTrust({ asset: neur }), false);
  }
  console.log(`nEUR     ${neurContractId}`);

  // 3. LeaguePool and the DemoVault wasm.
  const upload = async (wasm: Buffer): Promise<Buffer> => {
    await submit(keys.admin, Operation.uploadContractWasm({ wasm }), true);
    return createHash('sha256').update(wasm).digest();
  };
  const poolHash = await upload(poolWasm);
  const deployed = await submit(
    keys.admin,
    Operation.createCustomContract({
      address: Address.fromString(keys.admin.publicKey()),
      wasmHash: poolHash,
      salt: randomBytes(32),
      constructorArgs: [Address.fromString(keys.admin.publicKey()).toScVal(), Address.fromString(neurContractId).toScVal()],
    }),
    true,
  );
  if (deployed.returnValue === undefined) throw new Error('LeaguePool deployment returned no address');
  const leaguePoolId = String(scValToNative(deployed.returnValue));
  console.log(`LeaguePool ${leaguePoolId}`);
  const vaultHash = (await upload(vaultWasm)).toString('hex');
  console.log(`DemoVault wasm ${vaultHash}`);

  const deployment: Deployment = {
    network: 'testnet',
    neurAsset: `${NEUR_CODE}:${keys.issuer.publicKey()}`,
    neurContractId,
    leaguePoolId,
    demoVaultWasmHash: vaultHash,
    addresses: { admin: keys.admin.publicKey(), keeper: keys.keeper.publicKey(), issuer: keys.issuer.publicKey(), treasury: keys.treasury.publicKey() },
  };
  const now = new Date();
  await writeFile(join(repoRoot, 'contracts/.env.testnet'), publicEnvFile(deployment, now));
  const readmePath = join(repoRoot, 'contracts/README.md');
  await writeFile(readmePath, readmeWithAddresses(await readFile(readmePath, 'utf8'), deployment, now));
  console.log('Public addresses written to contracts/.env.testnet and contracts/README.md.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
