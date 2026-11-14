// In-memory testnet for tests: accounts, nEUR balances, DemoVault and LeaguePool with the same
// rules as the contracts (contracts/demo_vault, contracts/league_pool), Merkle proofs included.
import { randomBytes } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { hashPair, leafHash } from '@n0loss/merkle';
import type { ChainGateway, EpochOnChain, OnSubmitted, TxState, VaultConfig } from './gateway.js';

const PRICE_SCALE = 10_000_000n;
const BPS = 10_000n;

interface Vault {
  assets: bigint;
  totalShares: bigint;
  shares: Map<string, bigint>;
  highWater: bigint;
}

interface Epoch extends EpochOnChain {
  claimedIndexes: Set<number>;
}

export interface FakeOptions {
  /** Unix seconds, for claim expiry. */
  now?: () => number;
  poolBps?: number;
  treasuryBps?: number;
}

export class FakeGateway implements ChainGateway {
  readonly accounts = new Map<string, { trusts: boolean }>();
  readonly balances = new Map<string, bigint>();
  readonly vaults = new Map<string, Vault>();
  readonly epochs = new Map<bigint, Epoch>();
  readonly txs = new Map<string, { kind: string; detail: unknown }>();
  /** Operations that fail on purpose next (the kind of the next calls). */
  readonly failNext: string[] = [];
  /** Hashes sent but not confirmed yet (to test resuming a job). */
  readonly unconfirmed = new Set<string>();
  readonly pool = 'CFAKEPOOL';
  readonly treasury = 'GFAKETREASURY';
  readonly issuer = 'GFAKEISSUER';
  private readonly now: () => number;
  private readonly poolBps: bigint;
  private readonly treasuryBps: bigint;
  private vaultCount = 0;
  private readonly keeperSecret = Keypair.random().secret();
  readonly keeperAccount = Keypair.fromSecret(this.keeperSecret).publicKey();

  constructor(options: FakeOptions = {}) {
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.poolBps = BigInt(options.poolBps ?? 3000);
    this.treasuryBps = BigInt(options.treasuryBps ?? 1000);
    this.accounts.set(this.keeperAccount, { trusts: true });
  }

  balanceOf(address: string): bigint {
    return this.balances.get(address) ?? 0n;
  }

  private move(from: string | null, to: string | null, units: bigint): void {
    if (units < 0n) throw new Error('negative amount');
    if (from !== null) {
      const b = this.balanceOf(from);
      if (b < units) throw new Error(`insufficient balance in ${from}`);
      this.balances.set(from, b - units);
    }
    if (to !== null) this.balances.set(to, this.balanceOf(to) + units);
  }

  private async tx(kind: string, detail: unknown, onSubmitted: OnSubmitted | undefined, apply: () => void): Promise<string> {
    if (this.failNext[0] === kind) {
      this.failNext.shift();
      throw new Error(`simulated network failure in ${kind}`);
    }
    apply();
    const hash = randomBytes(32).toString('hex');
    this.txs.set(hash, { kind, detail });
    await onSubmitted?.(hash);
    return hash;
  }

  private requireTrust(account: string): void {
    if (account.startsWith('G') && !this.accounts.get(account)?.trusts) throw new Error(`${account} does not trust nEUR`);
  }

  private vault(id: string): Vault {
    const v = this.vaults.get(id);
    if (!v) throw new Error(`no vault ${id}`);
    return v;
  }

  createAccount(secret: string, onSubmitted?: OnSubmitted): Promise<string> {
    const pub = this.publicKeyOf(secret);
    return this.tx('createAccount', pub, onSubmitted, () => {
      if (this.accounts.has(pub)) throw new Error('account exists');
      this.accounts.set(pub, { trusts: false });
    });
  }

  trustNeur(secret: string, onSubmitted?: OnSubmitted): Promise<string> {
    const pub = this.publicKeyOf(secret);
    return this.tx('trustNeur', pub, onSubmitted, () => {
      const a = this.accounts.get(pub);
      if (!a) throw new Error('no account');
      a.trusts = true;
    });
  }

  mint(to: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('mint', { to, units }, onSubmitted, () => {
      this.requireTrust(to);
      this.move(null, to, units);
    });
  }

  burn(secret: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const from = this.publicKeyOf(secret);
    return this.tx('burn', { from, units }, onSubmitted, () => this.move(from, null, units));
  }

  deployVault(_config: VaultConfig, onSubmitted?: OnSubmitted): Promise<{ contractId: string; hash: string }> {
    this.vaultCount += 1;
    const contractId = `CFAKEVAULT${String(this.vaultCount)}`;
    return this.tx('deployVault', contractId, onSubmitted, () => {
      this.vaults.set(contractId, { assets: 0n, totalShares: 0n, shares: new Map(), highWater: PRICE_SCALE });
    }).then(hash => ({ contractId, hash }));
  }

  deposit(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const from = this.publicKeyOf(secret);
    return this.tx('deposit', { from, vault, units }, onSubmitted, () => {
      const v = this.vault(vault);
      if (units <= 0n) throw new Error('InvalidAmount');
      const minted = v.totalShares === 0n ? units : (units * v.totalShares) / v.assets;
      if (minted <= 0n) throw new Error('ZeroShares');
      this.move(from, vault, units);
      v.shares.set(from, (v.shares.get(from) ?? 0n) + minted);
      v.totalShares += minted;
      v.assets += units;
    });
  }

  withdraw(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    const from = this.publicKeyOf(secret);
    return this.tx('withdraw', { from, vault, units }, onSubmitted, () => {
      const v = this.vault(vault);
      const held = v.shares.get(from) ?? 0n;
      const price = v.totalShares === 0n ? PRICE_SCALE : (v.assets * PRICE_SCALE) / v.totalShares;
      const shares = [(units * PRICE_SCALE) / price, held].reduce((a, b) => (a < b ? a : b));
      if (shares <= 0n) throw new Error('InsufficientShares');
      const amount = (shares * v.assets) / v.totalShares;
      v.shares.set(from, held - shares);
      v.totalShares -= shares;
      v.assets -= amount;
      this.move(vault, from, amount);
    });
  }

  seedDeposit(vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return this.deposit(this.keeperSecret, vault, units, onSubmitted);
  }

  vaultTotalAssets(vault: string): Promise<bigint> {
    return Promise.resolve(this.vault(vault).assets);
  }

  reportYield(vault: string, epoch: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('reportYield', { vault, epoch }, onSubmitted, () => {
      const v = this.vault(vault);
      const gain = this.balanceOf(vault) - v.assets;
      if (gain <= 0n || v.totalShares === 0n) return;
      const atMark = (v.highWater * v.totalShares + PRICE_SCALE - 1n) / PRICE_SCALE;
      let distributable = v.assets + gain - atMark;
      if (distributable < 0n) distributable = 0n;
      if (distributable > gain) distributable = gain;
      const toPool = (distributable * this.poolBps) / BPS;
      const toTreasury = (distributable * this.treasuryBps) / BPS;
      this.move(vault, this.treasury, toTreasury);
      this.move(vault, this.pool, toPool);
      this.epochOf(epoch).fundedUnits += toPool;
      v.assets += gain - toPool - toTreasury;
      const price = (v.assets * PRICE_SCALE) / v.totalShares;
      if (price > v.highWater) v.highWater = price;
    });
  }

  simulateLoss(vault: string, bps: number, onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('simulateLoss', { vault, bps }, onSubmitted, () => {
      const v = this.vault(vault);
      const amount = (v.assets * BigInt(bps)) / BPS;
      this.move(vault, this.treasury, amount);
      v.assets -= amount;
    });
  }

  private epochOf(epoch: bigint): Epoch {
    let e = this.epochs.get(epoch);
    if (!e) {
      e = { root: null, totalUnits: 0n, fundedUnits: 0n, claimedUnits: 0n, expiresAt: 0, claimedIndexes: new Set() };
      this.epochs.set(epoch, e);
    }
    return e;
  }

  epochInfo(epoch: bigint): Promise<EpochOnChain> {
    const { root, totalUnits, fundedUnits, claimedUnits, expiresAt } = this.epochOf(epoch);
    return Promise.resolve({ root, totalUnits, fundedUnits, claimedUnits, expiresAt });
  }

  fundPool(epoch: bigint, units: bigint, onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('fundPool', { epoch, units }, onSubmitted, () => {
      this.move(this.keeperAccount, this.pool, units);
      this.epochOf(epoch).fundedUnits += units;
    });
  }

  publishRoot(epoch: bigint, rootHex: string, totalUnits: bigint, expiresAt: number, onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('publishRoot', { epoch, rootHex, totalUnits }, onSubmitted, () => {
      const e = this.epochOf(epoch);
      if (e.root !== null) throw new Error('RootAlreadyPublished');
      if (e.fundedUnits < totalUnits) throw new Error('NotFunded');
      e.root = rootHex;
      e.totalUnits = totalUnits;
      e.expiresAt = expiresAt;
    });
  }

  claim(epoch: bigint, index: number, account: string, units: bigint, proofHex: string[], onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('claim', { epoch, index, account, units }, onSubmitted, () => {
      const e = this.epochOf(epoch);
      if (e.root === null) throw new Error('NoRoot');
      if (this.now() > e.expiresAt) throw new Error('Expired');
      if (e.claimedIndexes.has(index)) throw new Error('AlreadyClaimed');
      const computed = proofHex.reduce((node, p) => hashPair(node, Buffer.from(p, 'hex')), leafHash({ index, account, amount: units }));
      if (computed.toString('hex') !== e.root) throw new Error('InvalidProof');
      if (e.claimedUnits + units > e.totalUnits) throw new Error('ExceedsTotal');
      e.claimedIndexes.add(index);
      e.claimedUnits += units;
      this.requireTrust(account);
      this.move(this.pool, account, units);
    });
  }

  extendTtl(contractIds: string[], onSubmitted?: OnSubmitted): Promise<string> {
    return this.tx('extendTtl', contractIds, onSubmitted, () => undefined);
  }

  txState(hash: string): Promise<TxState> {
    if (this.unconfirmed.has(hash)) return Promise.resolve('pending');
    return Promise.resolve(this.txs.has(hash) ? 'success' : 'missing');
  }

  publicKeyOf(secret: string): string {
    return Keypair.fromSecret(secret).publicKey();
  }

  newSecret(): string {
    return Keypair.random().secret();
  }
}
