// The optional emails of the reto: who gets them, when, and how they stop (SPEC.md, "Correos del reto").
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { claimPayroll, createDemoRouter, getState, localMidnight, makeDeposit, sendRetoEmails, startDemo } from '@n0loss/api/demo';
import type { Db, DemoDeps, FinishEmail, ReminderEmail, RetoEmail } from '@n0loss/api/demo';
import express from 'express';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

interface Mail { subject: string; html: string; text: string; headers: Record<string, string> }
const mail = createRequire(import.meta.url)('../../api/mail.js') as { retoReminderEmail: (e: ReminderEmail) => Mail; retoFinishEmail: (e: FinishEmail) => Mail };

const START = '2027-02-15';
const at = (day: number, hours: number): Date => new Date(localMidnight(START, 'Europe/Madrid').getTime() + ((day - 1) * 24 + hours) * 3_600_000);

let db: Db;
let now = at(1, 10);
let ids: number[];
let deps: DemoDeps;

const run = async (fail = false): Promise<RetoEmail[]> => {
  const sent: RetoEmail[] = [];
  await sendRetoEmails(db, now, emails => {
    if (fail) return Promise.reject(new Error('provider down'));
    sent.push(...emails);
    return Promise.resolve();
  });
  return sent;
};
const save = async (user: number, cents: number): Promise<void> => {
  await claimPayroll(deps, user);
  if (cents > 0) await makeDeposit(deps, user, cents);
};
const evening = (day: number): void => { now = at(day, 19); };
const night = async (day: number): Promise<void> => {
  now = at(day + 1, 0.1);
  await runNightlyClose(db, now);
};

beforeAll(async () => {
  db = await createTestDatabase();
  ids = await createAccounts(db, 3);
  await db.query('update account_users set email_confirmed_at = now() where email_confirmed_at is null');
  deps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => '1' };
  const [asked = 0, , quiet = 0] = ids;
  await startDemo(deps, asked, { objectiveCents: 3000, consentMetrics: false, emailUpdates: true });
  await startDemo(deps, ids[1] ?? 0, { objectiveCents: 3000, consentMetrics: false });
  await startDemo(deps, quiet, { objectiveCents: 3000, consentMetrics: false, emailUpdates: true });
}, 60_000);

describe('emails of the reto', () => {
  it('only go to whoever asked for them, and say so in the state', async () => {
    expect((await getState(deps, ids[0] ?? 0)).emailUpdates).toBe(true);
    expect((await getState(deps, ids[1] ?? 0)).emailUpdates).toBe(false);
  });

  it('remind whoever has not saved today, once a day, and nobody who has', async () => {
    await save(ids[0] ?? 0, 3000);
    await save(ids[1] ?? 0, 0);
    await save(ids[2] ?? 0, 0);
    evening(1);
    const sent = await run();
    expect(sent.map(e => e.userId)).toEqual([ids[2]]);
    expect(sent[0]).toMatchObject({ kind: 'reminder', day: 1, days: 21, objectiveCents: 3000, closesQuarter: false });
    expect(await run()).toEqual([]);
  });

  it('wait for the nightly close: no reminder about a day that is over', async () => {
    now = at(2, 0.01);
    expect(await run()).toEqual([]);
    await night(1);
  });

  it('a failed send is not marked as sent', async () => {
    evening(2);
    expect(await run(true)).toEqual([]);
    const sent = await run();
    expect(sent.map(e => e.userId)).toEqual([ids[0], ids[2]]);
    expect(sent[0]).toMatchObject({ streak: 1 });
    await night(2);
  });

  it('stop after three days in a row without entering', async () => {
    for (const day of [3, 4]) {
      evening(day);
      expect((await run()).map(e => e.userId), `day ${day}`).toEqual([ids[0], ids[2]]);
      await night(day);
    }
    evening(5);
    expect(await run()).toEqual([]);
  });

  it('the link stops them without a session; opening it changes nothing', async () => {
    const token = String((await db.query<{ email_token: string }>('select email_token from demo_profiles where user_id = $1', [ids[2]]))[0]?.email_token);
    const app = express();
    app.use(createDemoRouter({ ...deps, authenticate: () => Promise.resolve(null) }));
    const server = app.listen(0);
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/demo/emails/off?t=${token}`;
      const page = await fetch(url);
      expect(page.headers.get('referrer-policy')).toBe('same-origin');
      expect(await page.text()).toContain('Dejar de recibirlos');
      expect((await getState(deps, ids[2] ?? 0)).emailUpdates).toBe(true);
      const wrong = await fetch(url.replace(token, 'x'.repeat(32)), { method: 'POST' });
      expect(wrong.status).toBe(200);
      expect((await getState(deps, ids[2] ?? 0)).emailUpdates).toBe(true);
      const done = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
      expect(await done.text()).toContain('No te enviaremos más correos');
      expect((await getState(deps, ids[2] ?? 0)).emailUpdates).toBe(false);
    } finally { server.close(); }
  });

  it('send the result once, when the reto ends', async () => {
    for (let day = 5; day <= 21; day += 1) {
      now = at(day, 10);
      await save(ids[0] ?? 0, 3000);
      await night(day);
    }
    now = at(22, 19);
    const sent = await run();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: 'finish', userId: ids[0], complied: 18, days: 21 });
    expect((sent[0] as FinishEmail).savingsCents).toBeGreaterThan(50_000);
    expect(await run()).toEqual([]);
  }, 120_000);
});

describe('the templates', () => {
  const base = { userId: 1, email: 'x@example.com', token: 'tok', days: 21 };
  it('always carry how to stop, also for the mail app', () => {
    const reminder = mail.retoReminderEmail({ ...base, kind: 'reminder', day: 3, objectiveCents: 3050, streak: 1, closesQuarter: true });
    expect(reminder.text).toContain('30,50 nEUR');
    expect(reminder.text).toContain('Llevas 1 mes seguido. Esta noche se cierra el trimestre.');
    const finish = mail.retoFinishEmail({ ...base, kind: 'finish', complied: 18, savingsCents: 54_000, prizeCents: 120, stars: 9, inviteCode: null });
    expect(finish.subject).toBe('Tu reto ha terminado: 18 de 21 meses cumplidos');
    expect(finish.text).not.toContain('invitar');
    for (const m of [reminder, finish]) {
      expect(m.headers['List-Unsubscribe']).toBe('<https://n0loss.com/api/demo/emails/off?t=tok>');
      expect(m.html).toContain('/api/demo/emails/off?t=tok');
      expect(m.text).toContain('/api/demo/emails/off?t=tok');
    }
  });
});
