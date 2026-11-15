// What the demo needs from testnet, as one interface (SPEC.md, phase 6). SorobanGateway talks to
// Stellar testnet; FakeGateway reproduces the contracts in memory for the tests.
//
// Amounts are on-chain units: nEUR with 7 decimals (1 cent = 100,000 units, CLAUDE.md).

export const UNITS_PER_CENT = 100_000n;
export const centsToUnits = (cents: number): bigint => {
  if (!Number.isInteger(cents) || cents < 0) throw new RangeError(`Invalid cents: ${String(cents)}`);
  return BigInt(cents) * UNITS_PER_CENT;
};
/** Rounded down to whole cents. */
export const unitsToCents = (units: bigint): number => Number(units / UNITS_PER_CENT);

export type TxState = 'success' | 'pending' | 'failed' | 'missing';

/** Called with the hash right after sending, before waiting: the job keeps it to resume safely. */
export type OnSubmitted = (hash: string) => Promise<void> | void;

export interface EpochOnChain {
  root: string | null;
  totalUnits: bigint;
  fundedUnits: bigint;
  claimedUnits: bigint;
  expiresAt: number;
}

/** Constructor arguments of a DemoVault besides the addresses (they come from config/params). */
export interface VaultConfig {
  poolBps: number;
  treasuryBps: number;
  capAccountUnits: bigint;
  capTotalUnits: bigint;
}

export interface ChainGateway {
  /** The keeper's account: it funds LeaguePool and makes the seed deposits. */
  readonly keeperAccount: string;
  /** Keeper creates the account with some XLM for fees; the account then trusts nEUR. */
  createAccount(secret: string, onSubmitted?: OnSubmitted): Promise<string>;
  trustNeur(secret: string, onSubmitted?: OnSubmitted): Promise<string>;
  /** Issuer pays nEUR (mints) to an account or contract. */
  mint(to: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  /** The account pays nEUR back to the issuer (burns): the day-8 expense. */
  burn(secret: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  /** Admin deploys a DemoVault for a cohort group; returns its contract id. */
  deployVault(config: VaultConfig, onSubmitted?: OnSubmitted): Promise<{ contractId: string; hash: string }>;
  /** `secret` signs (the user, or the keeper for the seed deposit). */
  deposit(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  /** Withdraws about `units`, converted to shares at the current price (rounded down); never more than held. */
  withdraw(secret: string, vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  /** The keeper's seed deposit in a new vault (against the first-depositor attack). */
  seedDeposit(vault: string, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  vaultTotalAssets(vault: string): Promise<bigint>;
  /** Admin. Splits the vault's gain: 30% to LeaguePool for `epoch`, 10% to the treasury. */
  reportYield(vault: string, epoch: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  simulateLoss(vault: string, bps: number, onSubmitted?: OnSubmitted): Promise<string>;
  epochInfo(epoch: bigint): Promise<EpochOnChain>;
  /** Keeper funds an epoch of LeaguePool with nEUR it holds. */
  fundPool(epoch: bigint, units: bigint, onSubmitted?: OnSubmitted): Promise<string>;
  publishRoot(epoch: bigint, rootHex: string, totalUnits: bigint, expiresAt: number, onSubmitted?: OnSubmitted): Promise<string>;
  /** Anyone can call it (the keeper pays the fee); the money goes to `account`. */
  claim(epoch: bigint, index: number, account: string, units: bigint, proofHex: string[], onSubmitted?: OnSubmitted): Promise<string>;
  /** Extends the life of the contracts' instances and code (plus LeaguePool and the nEUR contract). */
  extendTtl(contractIds: string[], onSubmitted?: OnSubmitted): Promise<string>;
  /** State of a transaction sent before (to resume a job without sending it twice). */
  txState(hash: string): Promise<TxState>;
  /** Public key of a secret (no network). */
  publicKeyOf(secret: string): string;
  /** A new random secret key (no network). */
  newSecret(): string;
}
