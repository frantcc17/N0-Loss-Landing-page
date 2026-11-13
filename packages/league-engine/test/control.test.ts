import { describe, expect, it } from 'vitest';
import { closeMonth } from '../src/close-month.js';
import type { DayActivity, ParticipantState } from '../src/close-month.js';
import { closeControlMonth } from '../src/control.js';
import type { VaultState } from '../src/vault.js';
import { loadParams } from './helpers.js';

const real = (id: string, over: Partial<ParticipantState> = {}): ParticipantState => ({
  id, simProfile: null, simIndex: null, stellarAccount: null, excludedFromPrizes: false, joinedDay: 1,
  objectiveCents: 3000, shares: 0, streak: 0, netHistoryCents: [], bestAvg3Cents: 0, maxSavingsCents: 0, achievements: [],
  ...over,
});
const act = (depositsCents: number, withdrawalsCents = 0): DayActivity => ({ depositsCents, withdrawalsCents, completionHour: 1, adsCompleted: 0 });

describe('closeControlMonth', () => {
  it('grows savings like the league and keeps the 30% apart', () => {
    const params = loadParams();
    params.sponsor.enabled = false;
    params.events.shocks = [];
    const vault: VaultState = { assetsCents: 1_000_000, shares: 1_000_000, highWaterPrice: 1, lossMode: false };
    const control = closeControlMonth({ params, day: 2, vault, participants: [real('c', { shares: 50_000 })], realActivity: { c: act(3000) } });
    const league = closeMonth({ params, cohort: { id: 'x', seed: '1', day: 2 }, vault, participants: [real('l', { shares: 50_000 })], realActivity: { l: act(3000) } });
    expect(control.vault).toEqual(league.vault);
    expect(control.unsharedPoolCents).toBe(league.pool.yieldCents);
    expect(control.treasuryCents).toBe(337);
    expect(control.results[0]).toMatchObject({ participantId: 'c', netCents: 3000, complied: true, atCap: false });
    expect(control.participants[0]?.streak).toBe(1);
    expect(control.participants[0]?.netHistoryCents).toEqual([3000]);
  });

  it('applies the scripted loss, limits withdrawals and treats the cap as compliance', () => {
    const params = loadParams();
    const vault: VaultState = { assetsCents: 200_000, shares: 200_000, highWaterPrice: 1, lossMode: false };
    const out = closeControlMonth({
      params, day: 22, vault,
      participants: [real('capped', { shares: 100_000 }), real('out', { shares: 100_000 }), real('late', { joinedDay: 23 })],
      realActivity: { out: act(0, 999_999) },
    });
    expect(out.lossCents).toBeGreaterThan(0);
    expect(out.vault.lossMode).toBe(true);
    expect(out.results.map(r => r.participantId)).toEqual(['capped', 'out']);
    expect(out.results[0]?.complied).toBe(false); // the loss leaves it below the cap
    expect(out.results[1]?.netCents).toBeLessThan(-90_000);
    expect(out.participants[1]?.shares).toBe(0);
  });

  it('counts a saver at the cap with no withdrawal as compliant', () => {
    const params = loadParams();
    params.events.shocks = [];
    const vault: VaultState = { assetsCents: 100_000, shares: 100_000, highWaterPrice: 1, lossMode: false };
    const out = closeControlMonth({ params, day: 2, vault, participants: [real('c', { shares: 100_000 })], realActivity: {} });
    expect(out.results[0]).toMatchObject({ netCents: 0, atCap: true, complied: true });
  });

  it('rejects simulated participants', () => {
    const params = loadParams();
    const vault: VaultState = { assetsCents: 0, shares: 0, highWaterPrice: 1, lossMode: false };
    expect(() => closeControlMonth({ params, day: 1, vault, participants: [real('s', { simProfile: 'constant', simIndex: 0 })], realActivity: {} })).toThrow(RangeError);
  });
});
