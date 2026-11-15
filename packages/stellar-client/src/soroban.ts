// ChainGateway against Stellar testnet (Soroban RPC), with @stellar/stellar-sdk.
// Every call sends one transaction, reports its hash before waiting and waits for the result.
import { randomBytes } from 'node:crypto';
import {
  Account, Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder,
  nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import type { ChainGateway, EpochOnChain, OnSubmitted, TxState, VaultConfig } from './gateway.js';

const PRICE_SCALE = 10_000_000n;
/** A transaction can only land within this window, so a "missing" one after it can be sent again. */
export const TX_TIMEOUT_SECONDS = 60;
/** About 30 days of ledgers, as the contracts extend their own entries. */
const EXTEND_TO_LEDGERS = 30 * 17_280;

export interface TestnetConfig {
  rpcUrl: string;
  networkPassphrase: string;
  neurCode: string;
  issuerSecret: string;
  adminSecret: string;
  keeperSecret: string;
  treasuryAddress: string;
  neurContractId: string;
  leaguePoolId: string;
  demoVaultWasmHash: string;
  /** XLM the keeper gives each new account for fees. */
  accountStartingXlm: string;
}

const required = (env: Readonly<Record<string, string | undefined>>, name: string): string => {
  const v = env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};

/** Testnet settings from the environment (SPEC.md: addresses and keys only there). */
export function testnetConfigFromEnv(env: Readonly<Record<string, string | undefined>>): TestnetConfig {
  return {
    rpcUrl: env['STELLAR_RPC_URL'] ?? 'https://soroban-testnet.stellar.org',
    networkPassphrase: Networks.TESTNET,
    neurCode: 'nEUR',
    issuerSecret: required(env, 'ISSUER_SECRET'),
    adminSecret: required(env, 'ADMIN_SECRET'),
    keeperSecret: required(env, 'KEEPER_SECRET'),
    treasuryAddress: required(env, 'TREASURY_ADDRESS'),
    neurContractId: required(env, 'NEUR_CONTRACT_ID'),
    leaguePoolId: required(env, 'LEAGUE_POOL_ID'),
    demoVaultWasmHash: required(env, 'DEMO_VAULT_WASM_HASH'),
    accountStartingXlm: env['ACCOUNT_STARTING_XLM'] ?? '5',
  };
}

const u32 = (n: number): xdr.ScVal => nativeToScVal(n, { type: 'u32' });
const u64 = (n: bigint | number): xdr.ScVal => nativeToScVal(BigInt(n), { type: 'u64' });
const i128 = (n: bigint): xdr.ScVal => nativeToScVal(n, { type: 'i128' });
const addr = (a: string): xdr.ScVal => Address.fromString(a).toScVal();
const bytes32 = (hex: string): xdr.ScVal => {
  const b = Buffer.from(hex, 'hex');
  if (b.length !== 32) throw new RangeError('Expected 32 bytes');
  return xdr.ScVal.scvBytes(b);
};

export class SorobanGateway implements ChainGateway {
  private readonly server: rpc.Server;
  private readonly issuer: Keypair;
  private readonly admin: Keypair;
  private readonly keeper: Keypair;
  private readonly neur: Asset;

  constructor(private readonly config: TestnetConfig) {
    this.server = new rpc.Server(config.rpcUrl);
    this.issuer = Keypair.fromSecret(config.issuerSecret);
    this.admin = Keypair.fromSecret(config.adminSecret);
    this.keeper = Keypair.fromSecret(config.keeperSecret);
    this.neur = new Asset(config.neurCode, this.issuer.publicKey());
  }

  get keeperAccount(): string {
    return this.keeper.publicKey();
  }

  private async send(source: Keypair, operation: xdr.Operation, soroban: boolean, onSubmitted?: OnSubmitted, sorobanData?: xdr.SorobanTransactionData): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    const account = await this.server.getAccount(source.publicKey());
    const builder = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.config.networkPassphrase }).addOperation(operation).setTimeout(TX_TIMEOUT_SECONDS);
    if (sorobanData) builder.setSorobanData(sorobanData);
    let tx = builder.build();
    if (soroban) tx = await this.server.prepareTransaction(tx);
    tx.sign(source);
    const sent = await this.server.sendTransaction(tx);
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
      throw new Error(`Transaction rejected (${sent.status}): ${sent.errorResult?.toXDR('base64') ?? 'no detail'}`);
    }
    await onSubmitted?.(sent.hash);
    const result = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${sent.hash} ended as ${result.status}`);
    return result;
  }

  private async invoke(source: Keypair, contract: string, fn: string, args: xdr.ScVal[], onSubmitted?: OnSubmitted): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    return this.send(source, Operation.invokeContractFunction({ contract, function: fn, args }), true, onSubmitted);
  }

  /** Read-only call through simulation. */
  private async read(contract: string, fn: string, args: xdr.ScVal[]): Promise<unknown> {
    const tx = new TransactionBuilder(new Account(this.keeper.publicKey(), '0'), { fee: BASE_FEE, networkPassphrase: this.config.networkPassphrase })
      .addOperation(new Contract(contract).call(fn, ...args)).setTimeout(TX_TIMEOUT_SECONDS).build();
    const sim = await this.server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`Read ${fn} failed: ${rpc.Api.isSimulationError(sim) ? sim.error : 'no result'}`);
    return scValToNative(sim.result.retval);
  }

  async createAccount(secret: string, onSubmitted?: OnSubmitted): Promise<string> {
    const destination = Keypair.fromSecret(secret).publicKey();
    return (await this.send(this.keeper, Operation.createAccount({ destination, startingBalance: this.config.accountStartingXlm }), false, onSubmitted)).txHash;
  }

  async trustNeur(secret: string, onSubmitted?: OnSubmitted): Promise<string> {
    return (await this.send(Keypair.fromSecret(secret), Operation.changeTrust({ asset: this.neur }), false, onSubmitted)).txHash;
  }

  async mint(to: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    // The issuer's transfer through the asset contract mints, to accounts and contracts alike.
    return (await this.invoke(this.issuer, this.config.neurContractId, 'transfer', [addr(this.issuer.publicKey()), addr(to), i128(units)], onSubmitted)).txHash;
  }

  async burn(secret: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const kp = Keypair.fromSecret(secret);
    return (await this.invoke(kp, this.config.neurContractId, 'burn', [addr(kp.publicKey()), i128(units)], onSubmitted)).txHash;
  }

  async deployVault(config: VaultConfig, onSubmitted?: OnSubmitted): Promise<{ contractId: string; hash: string }> {
    const result = await this.send(this.admin, Operation.createCustomContract({
      address: Address.fromString(this.admin.publicKey()),
      wasmHash: Buffer.from(this.config.demoVaultWasmHash, 'hex'),
      salt: randomBytes(32),
      constructorArgs: [
        addr(this.admin.publicKey()), addr(this.config.neurContractId), addr(this.config.leaguePoolId), addr(this.config.treasuryAddress),
        u32(config.poolBps), u32(config.treasuryBps), i128(config.capAccountUnits), i128(config.capTotalUnits),
      ],
    }), true, onSubmitted);
    if (!result.returnValue) throw new Error('Vault deployment returned no address');
    return { contractId: String(scValToNative(result.returnValue)), hash: result.txHash };
  }

  async deposit(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const kp = Keypair.fromSecret(secret);
    return (await this.invoke(kp, vault, 'deposit', [addr(kp.publicKey()), i128(units)], onSubmitted)).txHash;
  }

  async withdraw(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const kp = Keypair.fromSecret(secret);
    const [price, held] = await Promise.all([this.read(vault, 'share_price', []), this.read(vault, 'shares_of', [addr(kp.publicKey())])]);
    const byAmount = (units * PRICE_SCALE) / BigInt(price as bigint);
    const shares = byAmount < BigInt(held as bigint) ? byAmount : BigInt(held as bigint);
    if (shares <= 0n) throw new Error('No shares to withdraw');
    return (await this.invoke(kp, vault, 'withdraw', [addr(kp.publicKey()), i128(shares)], onSubmitted)).txHash;
  }

  async seedDeposit(vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return this.deposit(this.config.keeperSecret, vault, units, onSubmitted);
  }

  async vaultTotalAssets(vault: string): Promise<bigint> {
    return BigInt(await this.read(vault, 'total_assets', []) as bigint);
  }

  async reportYield(vault: string, epoch: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return (await this.invoke(this.admin, vault, 'report_yield', [u64(epoch)], onSubmitted)).txHash;
  }

  async simulateLoss(vault: string, bps: number, onSubmitted?: OnSubmitted): Promise<string> {
    return (await this.invoke(this.admin, vault, 'simulate_loss', [u32(bps)], onSubmitted)).txHash;
  }

  async epochInfo(epoch: bigint): Promise<EpochOnChain> {
    const e = await this.read(this.config.leaguePoolId, 'epoch_info', [u64(epoch)]) as { root?: Uint8Array | null; total: bigint; funded: bigint; claimed: bigint; expires_at: bigint };
    return {
      root: e.root ? Buffer.from(e.root).toString('hex') : null,
      totalUnits: BigInt(e.total), fundedUnits: BigInt(e.funded), claimedUnits: BigInt(e.claimed), expiresAt: Number(e.expires_at),
    };
  }

  async fundPool(epoch: bigint, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return (await this.invoke(this.keeper, this.config.leaguePoolId, 'fund', [addr(this.keeper.publicKey()), u64(epoch), i128(units)], onSubmitted)).txHash;
  }

  async publishRoot(epoch: bigint, rootHex: string, totalUnits: bigint, expiresAt: number, onSubmitted?: OnSubmitted): Promise<string> {
    return (await this.invoke(this.admin, this.config.leaguePoolId, 'publish_root', [u64(epoch), bytes32(rootHex), i128(totalUnits), u64(expiresAt)], onSubmitted)).txHash;
  }

  async claim(epoch: bigint, index: number, account: string, units: bigint, proofHex: string[], onSubmitted?: OnSubmitted): Promise<string> {
    const proof = xdr.ScVal.scvVec(proofHex.map(bytes32));
    return (await this.invoke(this.keeper, this.config.leaguePoolId, 'claim', [u64(epoch), u32(index), addr(account), i128(units), proof], onSubmitted)).txHash;
  }

  async extendTtl(contractIds: string[], onSubmitted?: OnSubmitted): Promise<string> {
    // The given contracts plus LeaguePool and the nEUR asset contract: each instance, and the
    // wasm code each one runs (read from its instance; the asset contract has none).
    const ids = [...new Set([...contractIds, this.config.leaguePoolId, this.config.neurContractId])];
    const instanceKeys = ids.map(id => new Contract(id).getFootprint());
    const { entries } = await this.server.getLedgerEntries(...instanceKeys);
    const codeHashes = new Set<string>([this.config.demoVaultWasmHash]);
    for (const entry of entries) {
      const executable = entry.val.contractData().val().instance().executable();
      if (executable.switch() === xdr.ContractExecutableType.contractExecutableWasm()) codeHashes.add(executable.wasmHash().toString('hex'));
    }
    const keys = [
      ...instanceKeys,
      ...[...codeHashes].map(hash => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, 'hex') }))),
    ];
    const data = new SorobanDataBuilder().setReadOnly(keys).build();
    return (await this.send(this.keeper, Operation.extendFootprintTtl({ extendTo: EXTEND_TO_LEDGERS }), true, onSubmitted, data)).txHash;
  }

  async txState(hash: string): Promise<TxState> {
    const r = await this.server.getTransaction(hash);
    if (r.status === rpc.Api.GetTransactionStatus.SUCCESS) return 'success';
    if (r.status === rpc.Api.GetTransactionStatus.FAILED) return 'failed';
    return 'missing';
  }

  publicKeyOf(secret: string): string {
    return Keypair.fromSecret(secret).publicKey();
  }

  newSecret(): string {
    return Keypair.random().secret();
  }
}
