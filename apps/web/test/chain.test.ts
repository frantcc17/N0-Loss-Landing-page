// The chain at the cap in the web app (params v2): a league user fills the savings, sees the
// chain card, picks the first turn and, after the close, sees the pot collected.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { addDays, assignGroup, createDemoRouter, loadParams, localMidnight } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { runNightlyClose } from '@n0loss/keeper/src/close.js';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

const START = '2027-02-15';
const TZ = 'Europe/Madrid';
let now = new Date(localMidnight(START, TZ).getTime() + 9 * 3_600_000);
let db: Db;
let server: ReturnType<express.Express['listen']>;
let root: HTMLElement;
let app: DemoApp;

const at = (day: number, hour: number): Date => new Date(localMidnight(addDays(START, day - 1), TZ).getTime() + hour * 3_600_000);
async function settle(): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (root.dataset.busy === 'false') break;
  }
}
const screen = (): string => root.querySelector('[data-screen]')?.getAttribute('data-screen') ?? '';
async function click(action: string): Promise<void> {
  const el = root.querySelector<HTMLElement>(`[data-action="${action}"]`);
  if (!el) throw new Error(`No "${action}" on screen ${screen()}: ${root.textContent?.slice(0, 300)}`);
  el.click();
  await settle();
}
async function open(): Promise<void> {
  await app.refresh();
  await settle();
  for (let guard = 0; guard < 6 && screen() !== 'today'; guard += 1) {
    if (screen().startsWith('survey-')) {
      for (const select of root.querySelectorAll('select')) select.value = select.options[1]?.value ?? '';
      for (const radio of root.querySelectorAll<HTMLInputElement>('.option-card:first-of-type input')) radio.checked = true;
      await click('survey-submit');
    } else if (screen() === 'profile') {
      await click('profile-continue');
    } else if (screen() === 'result') {
      return;
    } else break;
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  const [userId] = await createAccounts(db, 1);
  const params = loadParams('v2');
  let seed = 1;
  while (assignGroup(String(seed), userId ?? 0, params) !== 'league') seed += 1;
  const express_ = express();
  express_.get('/account/me', (_req, res) => { res.json({ ok: true, authenticated: true, email: null, ref_code: 'X', challenge_days_required: 7 }); });
  express_.use(createDemoRouter({
    db, now: () => now, eventSalt: 'web-chain', adminEmails: [], newSeed: () => String(seed), startEnabled: true, paramsVersion: 'v2',
    authenticate: async () => ({ userId: userId ?? 0, email: 'chain@example.com' }),
  }));
  server = express_.listen(0);
  const api = new Api({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  root = document.createElement('div');
  document.body.append(root);
  app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta' });

  // Day 1: start, collect the payroll and fill the savings (an extra credit stands in for weeks of saving).
  await open();
  const objective = root.querySelector<HTMLInputElement>('input[name="objective"]');
  const consent = root.querySelector<HTMLInputElement>('input[name="consent"]');
  if (!objective || !consent) throw new Error(`No welcome form on screen ${screen()}`);
  objective.value = '30';
  consent.checked = true;
  await click('start');
  await open();
  await click('payroll');
  const participant = await db.query<{ id: string }>('select id from participants where user_id = $1', [userId]);
  await db.query("insert into movements (participant_id, day, kind, cents, occurred_at) values ($1, 1, 'bonus', $2, $3)", [participant[0]?.id, params.caps.perAccountCents, now]);
  await open();
  await click('fill-all');
  await click('deposit');
  await runNightlyClose(db, at(2, 0.1));
}, 300_000);

afterAll(() => {
  server.close();
});

describe('chain at the cap in the web app', () => {
  it('shows the chain card on the first day of the chain and lets the user pick a turn', async () => {
    now = at(2, 10);
    await open();
    if (screen() === 'result') await click('result-continue');
    expect(screen()).toBe('today');
    const card = root.querySelector('.card.chain');
    expect(card?.textContent).toContain('Cadena del tope · mes 1 de 12');
    expect(card?.textContent).toContain('Elige el mes en que quieres cobrar el bote');
    expect(root.textContent).toContain('Si retiras cualquier importe, sales de la cadena del tope');
    await click('chain-turn-1');
    expect(root.textContent).toContain('Has elegido cobrar en el mes 1 de la cadena.');
    expect(root.querySelector('[data-action="chain-turn-1"]')?.textContent).toBe('Mes 1 (tu turno)');
    await click('payroll');
    expect(root.querySelector('.card.chain')?.textContent).toContain('cobras el bote en el cierre de esta noche');
    // The payroll lands with motion: the coin drops and the account figure pulses.
    expect(root.querySelector('.payroll-done.coin-drop')).not.toBeNull();
    expect(root.querySelector('[data-figure="account"]')?.classList.contains('bump')).toBe(true);
    // Save or withdraw is one control: the withdraw form opens on demand.
    const panelOf = (action: string): HTMLElement | null | undefined => root.querySelector(`[data-action="${action}"]`)?.closest<HTMLElement>('.money-panel');
    expect([panelOf('deposit')?.hidden, panelOf('withdraw')?.hidden]).toEqual([false, true]);
    await click('mode-withdraw');
    expect([panelOf('deposit')?.hidden, panelOf('withdraw')?.hidden]).toEqual([true, false]);
    await click('mode-deposit');
    root.querySelector<HTMLElement>('[data-tab="league"]')?.click();
    await settle();
    expect(root.textContent).toContain('sigues en la liga con la regla de mantenimiento');
    expect(root.textContent).toContain('Vas en el puesto');
  }, 120_000);

  it('after the close, the result shows the pot collected', async () => {
    await runNightlyClose(db, at(3, 0.1));
    now = at(3, 10);
    await open();
    expect(screen()).toBe('result');
    expect(root.textContent).toContain('Era tu turno y has cobrado el bote');
    expect(root.textContent).toContain('Cobrar tu turno de la cadena');
    // The pot is collected with the claim button: credited to the Cuenta at once.
    await click('claim');
    expect(root.textContent).toContain('en tu Cuenta.');
    expect(root.textContent).toContain('Cobrado en tu Cuenta.');
  }, 120_000);
});
