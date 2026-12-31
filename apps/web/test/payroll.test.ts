// The payroll arrives by itself: once a day, also with two tabs, a failure or a page left open overnight.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api.js';
import type { Api, DemoState } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

function setup(payroll: (world: { claimed: boolean }) => Promise<unknown>): { root: HTMLElement; app: DemoApp; world: { claimed: boolean; account: number }; calls: () => number } {
  const world = { claimed: false, account: 0 };
  const state = (): DemoState => ({
    day: 2, group: 'control', alias: 'A', cohortSeq: 1, pendingSurveys: [], finished: false, objectiveCents: 4000, objectiveNextCents: null,
    netTodayCents: 0, accountCents: world.claimed ? world.account : 0, savings: { shares: '0', valueCents: 0 }, payrollClaimed: world.claimed, adsRemaining: 3, event: null, eventResolved: false,
    rules: { days: 21, payrollCents: 10000, annualYieldBps: 300, split: { userBps: 6000, poolBps: 3000, treasuryBps: 1000 }, participantsPerLeague: 1000, capCents: 100000, minObjectiveCents: 1000, maxAdsPerDay: 3, adPoolCents: 0, shocks: [], quarterly: null },
  } as unknown as DemoState);
  world.account = 10000;
  const spy = vi.fn(() => payroll(world));
  const api = { state: () => Promise.resolve(state()), payroll: spy, events: () => Promise.resolve({ accepted: 0 }) } as unknown as Api;
  const root = document.createElement('div');
  const app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: { getItem: () => '1', setItem: () => undefined }, origin: '', loginUrl: '' });
  return { root, app, world, calls: () => spy.mock.calls.length };
}

afterEach(() => { vi.useRealTimers(); });

describe('automatic payroll', () => {
  it('is received on entering and not asked for again', async () => {
    const t = setup(w => { w.claimed = true; return Promise.resolve({}); });
    await t.app.refresh();
    expect(t.root.querySelector('.payroll-done')?.textContent).toBe('Nómina de febrero+100 nEUR');
    await t.app.refresh();
    expect(t.calls()).toBe(1);
  });

  it('another tab got it first: shows it as received, with no error', async () => {
    const t = setup(w => { w.claimed = true; return Promise.reject(new ApiError(409, 'payroll_claimed', 'Ya has cobrado la nómina de hoy.')); });
    await t.app.refresh();
    expect(t.root.querySelector('.payroll-done')).not.toBeNull();
    expect(t.root.querySelector('.notice')).toBeNull();
  });

  it('if it fails, Hoy still loads and offers to try again', async () => {
    let ok = false;
    const t = setup(w => {
      if (!ok) return Promise.reject(new Error('offline'));
      w.claimed = true;
      return Promise.resolve({});
    });
    await t.app.refresh();
    expect(t.root.textContent).toContain('Tu nómina no ha llegado');
    expect(t.root.querySelector('[data-action="save-goal"]')).toBeNull();
    ok = true;
    t.root.querySelector<HTMLElement>('[data-action="payroll"]')?.click();
    await vi.waitFor(() => { expect(t.root.querySelector('.payroll-done')).not.toBeNull(); });
  });

  it('with less in the Cuenta than the objective, the button saves what there is', async () => {
    const t = setup(w => { w.claimed = true; return Promise.resolve({}); });
    t.world.account = 2500;
    await t.app.refresh();
    expect(t.root.querySelector('[data-action="save-goal"]')?.textContent).toBe('Ahorrar 25 nEUR');
    expect(t.root.querySelector('h1')?.textContent).toBe('Te faltan 40 nEUR para cumplir febrero');
  });

  it('another screen opens at its top; the same one keeps its place', async () => {
    const t = setup(w => { w.claimed = true; return Promise.resolve({}); });
    await t.app.refresh();
    document.documentElement.scrollTop = 500;
    await t.app.refresh();
    expect(document.documentElement.scrollTop).toBe(500);
    t.root.querySelector<HTMLElement>('[data-tab="howto"]')?.click();
    await vi.waitFor(() => { expect(t.root.querySelector('[data-screen="howto"]')).not.toBeNull(); });
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it('a page left open reloads on the next day in Madrid, not before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T20:00:00Z'));
    const t = setup(w => { w.claimed = true; return Promise.resolve({}); });
    await t.app.refresh();
    t.world.claimed = false;
    await t.app.resume();
    expect(t.calls()).toBe(1);
    vi.setSystemTime(new Date('2027-01-02T23:10:00Z'));
    await t.app.resume();
    expect(t.calls()).toBe(2);
  });
});
