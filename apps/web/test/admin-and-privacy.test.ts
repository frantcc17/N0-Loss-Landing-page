// Phase 4: the metrics panel renders the indicators with their status, filters reload it,
// non-admins are refused, and a user can delete their data from the web app.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createDemoRouter, localMidnight } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatValue, mountAdmin, renderReport } from '../src/admin.js';
import type { AdminReport } from '../src/admin.js';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

let db: Db;
let server: ReturnType<express.Express['listen']>;
let base = '';
let admin = 0;
let user = 0;
const now = new Date(localMidnight('2027-02-15', 'Europe/Madrid').getTime() + 10 * 3_600_000);

const settle = async (root: HTMLElement): Promise<void> => {
  for (let i = 0; i < 2000; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (root.dataset.busy === 'false' || root.querySelector('[data-screen="admin"], [data-screen="admin-error"]')) return;
  }
};

beforeAll(async () => {
  db = await createTestDatabase();
  [admin = 0, user = 0] = await createAccounts(db, 2);
  const app = express();
  app.get('/account/me', (_req, res) => { res.json({ ok: true, authenticated: true, ref_code: 'X', challenge_days_required: 7 }); });
  app.get('/waitlist/referral', (_req, res) => { res.json({ ok: true, invited: 0 }); });
  app.use(createDemoRouter({
    db, now: () => now, eventSalt: 's', adminEmails: ['admin@example.com'], startEnabled: true,
    authenticate: async req => {
      const id = Number(req.header('x-test-user'));
      return id ? { userId: id, email: id === admin ? 'admin@example.com' : 'user@example.com' } : null;
    },
  }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 120_000);

afterAll(() => {
  server.close();
});

const sample: AdminReport = {
  users: { league: 4, control: 3 },
  indicators: [
    { id: 'retention_d30', label: 'Retención D30', values: { league: 0.5, control: 0.25 }, threshold: 'Liga 8 puntos o más por encima de control', status: 'green' },
    { id: 'ads', label: 'Anuncios', values: { league: 0.4 }, threshold: '0,8 o más', status: 'red' },
    { id: 'deposit_intent_median', label: 'Mediana', values: { all: null }, threshold: '300 € o más', status: 'na' },
  ],
  funnel: { confirmedWaitlist: 10, visits: null, byChannel: [{ channel: 'instagram', campaign: 'otoño', started: 5, firstPayroll: 5, firstDeposit: 4, day7: 3, day30: 1, betaIntent: 1 }] },
  cohorts: [{ seq: 1, startDate: '2027-02-15', currentDay: 3, closed: false }],
  saverTypes: [{ type: 'leftover', users: 12, complied: 0.5, day7: 0.25, depositIntent: null }],
  channels: ['instagram'],
  closeRunsPendingOrFailed: 0,
  chainJobs: { pending: 2, failed: 1, oldestPendingAt: null },
  experiment: [
    { antiAttack: true, cohorts: 2, users: 6, indicators: [{ id: 'complied_days', label: 'Días cumplidos', values: { league: 0.7, control: 0.5 }, threshold: 'Comparativa', status: 'na' }] },
    { antiAttack: false, cohorts: 3, users: 9, indicators: [{ id: 'complied_days', label: 'Días cumplidos', values: { league: 0.6, control: 0.5 }, threshold: 'Comparativa', status: 'na' }] },
  ],
};

describe('metrics panel', () => {
  it('formats ratios as percentages, amounts in euros and counts as integers', () => {
    expect(formatValue('retention_d30', 0.5)).toBe('50 %');
    expect(formatValue('deposit_intent_median', 650)).toBe('650 €');
    expect(formatValue('sponsor_views', 12)).toBe('12');
    expect(formatValue('ads', 0.833)).toBe('0,83');
    expect(formatValue('ads', null)).toBe('—');
    expect(formatValue('chain_members', 3)).toBe('3');
    expect(formatValue('chain_paid', 1234)).toBe('12,34 nEUR');
  });

  it('compares the cohorts with and without the anti-attack fixes', () => {
    const el = renderReport(sample, { cohort: '', channel: '' }, () => undefined);
    expect(el.querySelector('.experiment')?.textContent).toContain('Cohortes pares con los arreglos: 2 (6 usuarios). Impares sin ellos: 3 (9 usuarios).');
    const cells = [...(el.querySelector('[data-experiment="complied_days"]')?.querySelectorAll('td') ?? [])].map(td => td.textContent);
    expect(cells).toEqual(['Días cumplidos', '70 %', '60 %', '50 %', '50 %']);
  });

  it('compares outcomes by saver type and warns about small samples', () => {
    const row = renderReport(sample, { cohort: '', channel: '' }, () => undefined).querySelector('[data-saver="leftover"]');
    expect([...(row?.children ?? [])].map(c => c.textContent)).toEqual(['De lo que sobra', '12', '50 %', '25 %', '—']);
  });

  it('shows every indicator with its status and the funnel', () => {
    const el = renderReport(sample, { cohort: '', channel: '' }, () => undefined);
    const status = (id: string) => el.querySelector(`[data-indicator="${id}"] .status`)?.textContent;
    expect(status('retention_d30')).toBe('En verde');
    expect(status('ads')).toBe('En rojo');
    expect(status('deposit_intent_median')).toBe('Sin datos');
    expect(el.querySelector('.funnel tbody')?.textContent).toContain('instagram');
    expect(el.querySelector('[data-action="export-csv"]')?.getAttribute('href')).toBe('/api/admin/events.csv');
    expect(el.querySelector('[data-figure="chain-jobs"]')?.textContent).toBe('Transacciones de testnet: 2 pendientes y 1 fallidas.');
  });

  it('reloads with the chosen filters', () => {
    let chosen: { cohort: string; channel: string } | null = null;
    const el = renderReport(sample, { cohort: '', channel: '' }, f => { chosen = f; });
    const channel = el.querySelector<HTMLSelectElement>('select[name="channel"]');
    if (!channel) throw new Error('No channel filter');
    channel.value = 'instagram';
    channel.dispatchEvent(new Event('change'));
    expect(chosen).toEqual({ cohort: '', channel: 'instagram' });
  });

  it('loads the real report for an admin and refuses everyone else', async () => {
    const root = document.createElement('div');
    await mountAdmin(root, base, { 'x-test-user': String(admin) });
    expect(root.querySelector('[data-screen="admin"]')).not.toBeNull();
    expect(root.querySelectorAll('[data-indicator]').length).toBeGreaterThanOrEqual(15);
    const other = document.createElement('div');
    await mountAdmin(other, base, { 'x-test-user': String(user) });
    expect(other.textContent).toContain('No autorizado');
    const anonymous = document.createElement('div');
    await mountAdmin(anonymous, base, {});
    expect(anonymous.querySelector('a[href="/cuenta?next=/reto/admin"]')).not.toBeNull();
  });

  it('serves the CSV only to admins', async () => {
    expect((await fetch(`${base}/admin/events.csv`, { headers: { 'x-test-user': String(user) } })).status).toBe(403);
    const res = await fetch(`${base}/admin/events.csv`, { headers: { 'x-test-user': String(admin) } });
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect((await res.text()).split('\n')[0]).toBe('id,anon_id,event,props,group,cohort,day,at');
  });
});

describe('delete my data from the web app', () => {
  it('asks for confirmation, deletes and goes back to the welcome screen', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const api = new Api({ base, headers: { 'x-test-user': String(user) } });
    const app = new DemoApp(root, { api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta' });
    await api.start(3000, true);
    await api.survey(1, { monthly_savings: '0' });
    await app.refresh();
    await settle(root);
    root.querySelector<HTMLElement>('[data-tab="howto"]')?.click();
    await settle(root);
    const confirmBox = root.querySelector<HTMLElement>('.confirm');
    expect(confirmBox?.hidden).toBe(true);
    root.querySelector<HTMLElement>('[data-action="delete-data"]')?.click();
    expect(confirmBox?.hidden).toBe(false);
    root.querySelector<HTMLElement>('[data-action="delete-confirm"]')?.click();
    await settle(root);
    expect(root.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('welcome');
    expect((await db.query('select 1 from demo_profiles where user_id = $1', [user])).length).toBe(0);
    expect((await db.query('select 1 from survey_answers where user_id = $1', [user])).length).toBe(0);
  });
});
