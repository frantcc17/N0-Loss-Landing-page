// Whoever started in the control group and was moved to the league sees what has changed, once.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { assignGroup, createDemoRouter, loadParams, localMidnight, moveControlToLeague } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

const now = new Date(localMidnight('2027-02-15', 'Europe/Madrid').getTime() + 10 * 3_600_000);
let db: Db;
let server: ReturnType<express.Express['listen']>;
let root: HTMLElement;
let app: DemoApp;

async function settle(): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (root.dataset.busy === 'false') break;
  }
}
async function refresh(): Promise<void> {
  await app.refresh();
  await settle();
}
const tabs = (): string[] => [...root.querySelectorAll('nav button')].map(b => b.textContent ?? '');

beforeAll(async () => {
  db = await createTestDatabase();
  const [userId = 0] = await createAccounts(db, 1);
  let seed = 1;
  while (assignGroup(String(seed), userId, loadParams(), 5000) !== 'control') seed += 1;
  const web = express();
  web.use(createDemoRouter({
    db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed), controlShareBps: 5000, startEnabled: true,
    authenticate: async () => ({ userId, email: 'x@example.com' }),
  }));
  server = web.listen(0);
  const api = new Api({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  await api.start(3000, false);
  await api.survey(1, { monthly_savings: '50-100', saving_purpose: 'colchon' });
  root = document.createElement('div');
  document.body.append(root);
  app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta' });
  await refresh();
}, 60_000);

afterAll(() => {
  server.close();
});

describe('from the control group to the league, in the app', () => {
  it('before: no league in the menu and no notice', () => {
    expect(tabs().join(' ')).not.toContain('Liga');
    expect(root.textContent).not.toContain('Ahora juegas en la liga');
  });

  it('after: every section is there, with a notice that stays closed once read', async () => {
    const cohort = (await db.query<{ id: string }>('select id from cohorts'))[0]?.id ?? '';
    expect(await moveControlToLeague(db, cohort, now)).toBe(1);
    await refresh();
    expect(tabs().join(' ')).toContain('Liga');
    expect(root.textContent).toContain('Ahora juegas en la liga');
    expect(root.querySelector('.league-news')?.textContent).toContain('puedes optar a los premios');
    // Team accounts play but never win: the notice must not promise it.
    await db.query('update participants set excluded_from_prizes = true where user_id is not null');
    await refresh();
    expect(root.querySelector('.league-news')?.textContent).toContain('no optan a premios');
    expect(root.querySelector('.league-news')?.textContent).not.toContain('puedes optar');
    root.querySelector<HTMLElement>('[data-action="league-news-close"]')?.click();
    await settle();
    expect(root.textContent).not.toContain('Ahora juegas en la liga');
  });

  it('the emails are offered only once today is done, and can be turned off in «Cómo funciona»', async () => {
    const press = async (sel: string): Promise<void> => {
      const el = root.querySelector<HTMLElement>(sel);
      if (!el) throw new Error(`No ${sel}`);
      el.click();
      await settle();
    };
    expect(root.querySelector('.email-offer')).toBeNull();
    await press('[data-action="save-goal"]');
    await refresh();
    expect(root.querySelector('.email-offer')?.textContent).toContain('solo los días que aún no hayas ahorrado');
    await press('[data-action="emails-on"]');
    expect(root.querySelector('.email-offer')).toBeNull();
    await press('[data-tab="howto"]');
    await press('[data-action="emails-off"]');
    expect(root.querySelector('[data-action="emails-on"]')).not.toBeNull();
  });
});
