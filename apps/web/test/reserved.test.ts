// January cohort through the web app (params v4): starting before 1 January reserves a place and
// shows the countdown; on 1 January the same user lands in the normal start of the reto.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createDemoRouter, localMidnight } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';
import { shareCardSvg, shareSentence } from '../src/widgets.js';

const TZ = 'Europe/Madrid';
let now = new Date(localMidnight('2026-12-23', TZ).getTime() + 18 * 3_600_000);
let db: Db;
let server: ReturnType<express.Express['listen']>;
let root: HTMLElement;
let app: DemoApp;
let api: Api;
let accountWorks = true;

async function settle(): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (root.dataset.busy === 'false') break;
  }
}
const screen = (): string => root.querySelector('[data-screen]')?.getAttribute('data-screen') ?? '';
async function click(action: string): Promise<void> {
  const el = root.querySelector<HTMLElement>(`[data-action="${action}"]`);
  if (!el) throw new Error(`No "${action}" on ${screen()}`);
  el.click();
  await settle();
}

beforeAll(async () => {
  // The countdown reads the browser clock: fixed, so the test does not depend on the day it runs.
  vi.useFakeTimers({ toFake: ['Date'], now });
  db = await createTestDatabase();
  const [user] = await createAccounts(db, 1);
  const web = express();
  web.get('/account/me', (_req, res) => { res.json({ ok: true, authenticated: true, email: null, ref_code: accountWorks ? 'MICODIGO' : null, challenge_days_required: 7 }); });
  web.use(createDemoRouter({
    db, now: () => now, eventSalt: 'r', adminEmails: [], newSeed: () => '1', startEnabled: true,
    authenticate: async req => (Number(req.header('x-test-user')) ? { userId: Number(req.header('x-test-user')), email: 'r@example.com' } : null),
  }));
  server = web.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  root = document.createElement('div');
  document.body.append(root);
  api = new Api({ base, headers: { 'x-test-user': String(user) } });
  app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta' });
  await app.refresh();
  await settle();
}, 120_000);

afterAll(() => {
  vi.useRealTimers();
  server.close();
});

describe('the January cohort in the web app', () => {
  it('starting on 23 December reserves a place and shows the countdown to 1 January', async () => {
    expect(screen()).toBe('welcome');
    const objective = root.querySelector<HTMLInputElement>('input[name="objective"]');
    if (!objective) throw new Error('No objective field');
    objective.value = '40';
    await click('start');
    expect(screen()).toBe('reserved');
    const text = root.textContent ?? '';
    expect(text).toContain('Tu reto empieza el 1 de enero');
    expect(text).toContain('Plaza reservada. Tu reto empieza el 1 de enero.');
    expect(text).toContain('Ya estás en la lista de espera de N0Loss.');
    expect(Number(root.querySelector('[data-figure="days-left"]')?.textContent)).toBeGreaterThanOrEqual(0);
  });

  it('the public counter counts the reservation', async () => {
    expect(await api.reservations()).toMatchObject({ startsOn: '2027-01-01' });
  });

  it('the waiting screen shows the invitation link itself, ready to copy or send', async () => {
    const link = 'https://n0loss.com/?invita=MICODIGO';
    expect(root.querySelector('[data-figure="invite-link"]')?.textContent).toBe(link);
    const whatsapp = new URL(root.querySelector('[data-action="invite-whatsapp"]')?.getAttribute('href') ?? '');
    expect(whatsapp.searchParams.get('text')).toContain('El 1 de enero empiezo un reto');
    expect(whatsapp.searchParams.get('text')).toContain(link);
    accountWorks = false;
    await app.refresh();
    await settle();
    expect(screen()).toBe('reserved');
    expect(root.textContent).toContain('No hemos podido cargar tu enlace.');
    accountWorks = true;
    await click('invite-retry');
    expect(root.querySelector('[data-figure="invite-link"]')?.textContent).toBe(link);
    // Without clipboard access it says so instead of claiming it was copied.
    await click('invite-copy');
    expect(root.textContent).toContain('mantén pulsado el enlace');
  });

  it('on 1 January the same user starts the reto with the first survey', async () => {
    now = new Date(localMidnight('2027-01-01', TZ).getTime() + 9 * 3_600_000);
    vi.setSystemTime(now);
    await app.refresh();
    await settle();
    expect(screen()).toBe('survey-1');
  });

  it('the share card says the streak and the stars, never an amount', () => {
    const svg = shareCardSvg({ streak: 6, stars: 14, milestone: 'Trimestre 2 cumplido' });
    expect(svg).toContain(shareSentence(6));
    expect(svg).toContain('Llevo 6 meses de racha en N0Loss');
    expect(svg).toContain('14 estrellas');
    expect(svg).not.toMatch(/nEUR|€/);
    expect(shareSentence(1)).toBe('Llevo 1 mes de racha en N0Loss');
  });
});
