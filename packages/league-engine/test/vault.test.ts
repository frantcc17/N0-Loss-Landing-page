import { describe, expect, it } from 'vitest';
import { applyLoss, applyYield, deposit, emptyVault, grossMonthlyYieldCents, sharePrice, splitGain, withdraw } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';
import { loadParams } from './helpers.js';

const params = loadParams();
const funded = (assets: number): VaultState => ({ assetsCents: assets, shares: assets, highWaterPrice: 1, lossMode: false });

describe('shares', () => {
  it('starts at one cent per share and round-trips deposits and withdrawals', () => {
    const v0 = emptyVault();
    expect(sharePrice(v0)).toBe(1);
    const { vault: v1, shares } = deposit(v0, 10000);
    expect(shares).toBe(10000);
    const { vault: v2, shares: burned } = withdraw(v1, 10000);
    expect(burned).toBe(10000);
    expect(v2.assetsCents).toBe(0);
    expect(v2.shares).toBe(0);
  });

  it('mints fewer shares after the price goes up', () => {
    const v = { ...funded(10000), assetsCents: 20000 };
    expect(deposit(v, 1000).shares).toBe(500);
  });

  it('rejects invalid amounts', () => {
    expect(() => deposit(emptyVault(), -1)).toThrow(RangeError);
    expect(() => deposit(emptyVault(), 1.5)).toThrow(RangeError);
    expect(() => withdraw(funded(100), 101)).toThrow(RangeError);
    expect(() => withdraw(funded(100), -1)).toThrow(RangeError);
  });
});

describe('yield and high-water mark', () => {
  it('computes the gross monthly yield on 90% invested at 4.5%', () => {
    // 1,000,000 × 0.9 × 0.045 / 12 = 3,375
    expect(grossMonthlyYieldCents(1_000_000, params)).toBe(3375);
    expect(grossMonthlyYieldCents(1000, params)).toBe(3); // 3.375 rounded down
  });

  it('splits a gain of 100 into 60 kept, 30 to the pool and 10 to the treasury', () => {
    const { vault, split } = splitGain(funded(100_000), 100, params);
    expect(split).toEqual({ grossCents: 100, toVaultCents: 60, toPoolCents: 30, toTreasuryCents: 10 });
    expect(vault.assetsCents).toBe(100_060);
    expect(vault.highWaterPrice).toBeCloseTo(1.0006, 12);
    expect(vault.lossMode).toBe(false);
  });

  it('does nothing without shares or gain', () => {
    expect(applyYield(emptyVault(), params).split.grossCents).toBe(0);
    expect(splitGain(funded(100), 0, params).split.grossCents).toBe(0);
  });

  it('keeps everything in loss mode and only splits the part above the mark when crossing it', () => {
    const lost = applyLoss(funded(100_000), 500);
    expect(lost.lossCents).toBe(5000);
    expect(lost.vault.lossMode).toBe(true);
    expect(lost.vault.highWaterPrice).toBe(1);

    const below = splitGain(lost.vault, 3000, params);
    expect(below.split).toEqual({ grossCents: 3000, toVaultCents: 3000, toPoolCents: 0, toTreasuryCents: 0 });
    expect(below.vault.lossMode).toBe(true);

    const crossing = splitGain(below.vault, 10_000, params);
    // assets 98,000 + 10,000 = 108,000; mark × shares = 100,000; 8,000 above the mark.
    expect(crossing.split).toEqual({ grossCents: 10_000, toVaultCents: 6800, toPoolCents: 2400, toTreasuryCents: 800 });
    expect(crossing.vault.lossMode).toBe(false);
    expect(crossing.vault.highWaterPrice).toBeCloseTo(1.048, 12);
  });

  it('applies the monthly yield through splitGain', () => {
    const { split } = applyYield(funded(1_000_000), params);
    expect(split.grossCents).toBe(3375);
    expect(split.toPoolCents + split.toTreasuryCents + split.toVaultCents).toBe(3375);
    expect(split.toPoolCents).toBe(1012);
    expect(split.toTreasuryCents).toBe(337);
  });

  it('does not enter loss mode on an empty vault', () => {
    expect(applyLoss(emptyVault(), 500).vault.lossMode).toBe(false);
  });
});
