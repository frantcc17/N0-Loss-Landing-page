// Off-chain mirror of the DemoVault accounting (SPEC.md, "Motor de liga", steps 2-3,
// and "DemoVault"). Assets are integer cents; shares are fractional. The share price is
// assets / shares, in cents per share. The high-water mark never goes down.

import type { Params } from './params.js';

const BPS = 10_000;
const MONTHS_PER_YEAR = 12;
/** Price of a share in an empty vault: one cent per share. */
export const INITIAL_PRICE = 1;

export interface VaultState {
  assetsCents: number;
  shares: number;
  highWaterPrice: number;
  lossMode: boolean;
}

export interface YieldSplit {
  grossCents: number;
  toVaultCents: number;
  toPoolCents: number;
  toTreasuryCents: number;
}

export function emptyVault(): VaultState {
  return { assetsCents: 0, shares: 0, highWaterPrice: INITIAL_PRICE, lossMode: false };
}

export function sharePrice(vault: VaultState): number {
  return vault.shares > 0 ? vault.assetsCents / vault.shares : INITIAL_PRICE;
}

/** Gross monthly yield on the vault assets: assets × invested × annual rate / 12, rounded down. */
export function grossMonthlyYieldCents(assetsCents: number, params: Params): number {
  const { investedBps, annualBps } = params.yield;
  return Math.floor((assetsCents * investedBps * annualBps) / (BPS * BPS * MONTHS_PER_YEAR));
}

/**
 * Adds a month of yield. Only the part that takes the share price above the
 * high-water mark is split (pool and treasury); the rest stays in the vault.
 * Below the mark (loss mode) everything stays in the vault.
 */
export function applyYield(vault: VaultState, params: Params): { vault: VaultState; split: YieldSplit } {
  const gross = vault.shares > 0 ? grossMonthlyYieldCents(vault.assetsCents, params) : 0;
  return splitGain(vault, gross, params);
}

/**
 * Splits a gain of `gross` cents like DemoVault.report_yield: only the part
 * above the high-water mark (assets above mark × shares) is distributable.
 */
export function splitGain(vault: VaultState, gross: number, params: Params): { vault: VaultState; split: YieldSplit } {
  if (gross <= 0 || vault.shares <= 0) {
    return { vault: { ...vault }, split: { grossCents: 0, toVaultCents: 0, toPoolCents: 0, toTreasuryCents: 0 } };
  }
  const aboveMark = Math.floor(vault.assetsCents + gross - vault.highWaterPrice * vault.shares);
  const distributable = Math.max(0, Math.min(gross, aboveMark));
  const toPool = Math.floor((distributable * params.yield.splitPoolBps) / BPS);
  const toTreasury = Math.floor((distributable * params.yield.splitTreasuryBps) / BPS);
  const toVault = gross - toPool - toTreasury;
  const assetsCents = vault.assetsCents + toVault;
  const price = assetsCents / vault.shares;
  const highWaterPrice = Math.max(vault.highWaterPrice, price);
  return {
    vault: { assetsCents, shares: vault.shares, highWaterPrice, lossMode: price < highWaterPrice },
    split: { grossCents: gross, toVaultCents: toVault, toPoolCents: toPool, toTreasuryCents: toTreasury },
  };
}

/** Scripted loss: removes `bps` of the assets. The high-water mark does not move. */
export function applyLoss(vault: VaultState, bps: number): { vault: VaultState; lossCents: number } {
  const lossCents = Math.floor((vault.assetsCents * bps) / BPS);
  const assetsCents = vault.assetsCents - lossCents;
  const next = { ...vault, assetsCents };
  next.lossMode = vault.shares > 0 && sharePrice(next) < vault.highWaterPrice;
  return { vault: next, lossCents };
}

/** Mints shares for a deposit at the current price. */
export function deposit(vault: VaultState, cents: number): { vault: VaultState; shares: number } {
  if (!Number.isInteger(cents) || cents < 0) throw new RangeError('Deposits are non-negative integer cents');
  const shares = cents / sharePrice(vault);
  return { vault: { ...vault, assetsCents: vault.assetsCents + cents, shares: vault.shares + shares }, shares };
}

/** Burns the shares worth `cents` at the current price. */
export function withdraw(vault: VaultState, cents: number): { vault: VaultState; shares: number } {
  if (!Number.isInteger(cents) || cents < 0) throw new RangeError('Withdrawals are non-negative integer cents');
  if (cents > vault.assetsCents) throw new RangeError('Withdrawal exceeds the vault assets');
  const shares = cents / sharePrice(vault);
  return { vault: { ...vault, assetsCents: vault.assetsCents - cents, shares: Math.max(0, vault.shares - shares) }, shares };
}
