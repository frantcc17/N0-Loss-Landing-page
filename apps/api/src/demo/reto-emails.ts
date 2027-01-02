// Emails of the reto (SPEC.md, "Correos del reto"): only to whoever asks for them. A reminder on the
// days that are still without savings and a summary when the reto ends. Every email carries a token
// that turns them off without signing in.

import { randomBytes } from 'node:crypto';
import { isQuarterly } from '@n0loss/league-engine';
import type { Db } from './db.js';
import { loadParams } from './params.js';
import { starTotals } from './quarterly.js';
import { getCohort, getDemoProfile, savingsNow } from './store.js';
import { addDays, localDate } from './time.js';

/** At most this many profiles per kind and run; the mail provider takes 100 per request. */
const PROFILES_PER_RUN = 500;
const BATCH = 100;
/** Days in a row without entering after which the reminders stop: whoever left does not want them. */
const QUIET_AFTER_DAYS = 3;
/** Days after the end in which a missed summary is still sent. */
const FINISH_GRACE_DAYS = 2;

interface Base { userId: number; email: string; token: string; days: number }
export interface ReminderEmail extends Base { kind: 'reminder'; day: number; objectiveCents: number; streak: number; closesQuarter: boolean }
export interface FinishEmail extends Base { kind: 'finish'; complied: number; savingsCents: number; prizeCents: number; stars: number; inviteCode: string | null }
export type RetoEmail = ReminderEmail | FinishEmail;

/** Turns the emails on or off for a user; the token is created the first time. */
export async function setEmailUpdates(db: Db, userId: number, enabled: boolean): Promise<boolean> {
  const rows = await db.query(
    'update demo_profiles set email_updates = $2, email_token = coalesce(email_token, $3) where user_id = $1 returning user_id',
    [userId, enabled, randomBytes(24).toString('base64url')],
  );
  return rows.length > 0;
}

/** From the link of an email, without a session. Answers the same whether the token exists or not. */
export async function stopEmailsByToken(db: Db, token: unknown): Promise<void> {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) return;
  await db.query('update demo_profiles set email_updates = false where email_token = $1', [token]);
}

/** Who has not saved yet today, entered in the last days and has had no reminder today. */
export async function dueReminders(db: Db, now: Date): Promise<ReminderEmail[]> {
  const rows = await db.query<{ user_id: string | number; email: string; email_token: string; cohort_id: string; objective_cents: number; streak: number }>(
    `select d.user_id, a.email, d.email_token, d.cohort_id, d.objective_cents, p.streak
       from demo_profiles d
       join cohorts c on c.id = d.cohort_id
       join participants p on p.cohort_id = d.cohort_id and p.user_id = d.user_id
       join account_users a on a.id = d.user_id
      where d.email_updates and d.email_token is not null and a.email_confirmed_at is not null
        and not c.closed and d.reminded_day is distinct from c.current_day
        and not exists (select 1 from movements m where m.participant_id = p.id and m.day = c.current_day and m.kind = 'deposit')
        and c.current_day - coalesce((select max(m.day) from movements m where m.participant_id = p.id and m.kind = 'payroll'), p.joined_day - 1) <= ${QUIET_AFTER_DAYS}
      order by d.user_id
      limit ${PROFILES_PER_RUN}`,
  );
  const due: ReminderEmail[] = [];
  for (const r of rows) {
    const [cohort, profile] = [await getCohort(db, r.cohort_id), await getDemoProfile(db, Number(r.user_id))];
    if (!cohort || !profile) continue;
    const params = loadParams(cohort.paramsVersion);
    // Not before the cohort starts, nor while last night's close is still missing.
    if (addDays(cohort.startDate, cohort.currentDay - 1) !== localDate(now, params.demo.timezone)) continue;
    // At the cap the month is complied without saving.
    if ((await savingsNow(db, cohort, profile.group, profile.participantId)).valueCents >= params.caps.perAccountCents) continue;
    due.push({
      kind: 'reminder', userId: profile.userId, email: r.email, token: r.email_token, day: cohort.currentDay, days: params.demo.days,
      objectiveCents: Number(r.objective_cents), streak: Number(r.streak),
      closesQuarter: isQuarterly(params) && cohort.currentDay % params.quarterly.monthsPerQuarter === 0,
    });
  }
  return due;
}

/** Whoever finished the reto in the last days and has had no summary. */
export async function dueFinishEmails(db: Db, now: Date): Promise<FinishEmail[]> {
  const rows = await db.query<{ user_id: string | number; email: string; email_token: string; cohort_id: string; participant_id: string; ref_code: string | null; complied: string | number; savings: string | number | null; prizes: string | number }>(
    `select d.user_id, a.email, d.email_token, d.cohort_id, p.id as participant_id, w.ref_code,
            (select count(*) from month_results r where r.participant_id = p.id and r.complied) as complied,
            (select r.savings_cents from month_results r where r.participant_id = p.id order by r.day desc limit 1) as savings,
            (select coalesce(sum(r.prize_cents), 0) from month_results r where r.participant_id = p.id) as prizes
       from demo_profiles d
       join cohorts c on c.id = d.cohort_id
       join participants p on p.cohort_id = d.cohort_id and p.user_id = d.user_id
       join account_users a on a.id = d.user_id
       left join waitlist w on w.id = a.waitlist_id
      where d.email_updates and d.email_token is not null and a.email_confirmed_at is not null
        and c.closed and d.finish_email_sent_at is null
      order by d.user_id
      limit ${PROFILES_PER_RUN}`,
  );
  const due: FinishEmail[] = [];
  for (const r of rows) {
    const cohort = await getCohort(db, r.cohort_id);
    if (!cohort) continue;
    const params = loadParams(cohort.paramsVersion);
    if (localDate(now, params.demo.timezone) > addDays(cohort.startDate, params.demo.days + FINISH_GRACE_DAYS)) continue;
    const stars = await starTotals(db, r.participant_id);
    due.push({
      kind: 'finish', userId: Number(r.user_id), email: r.email, token: r.email_token, days: params.demo.days, complied: Number(r.complied),
      savingsCents: Math.floor(Number(r.savings ?? 0)), prizeCents: Number(r.prizes), stars: Object.values(stars).reduce((a, b) => a + b, 0), inviteCode: r.ref_code,
    });
  }
  return due;
}

/**
 * Sends what is due, in batches. The mark goes in before sending, so a second run on the same day
 * never repeats an email; a batch that fails is unmarked for the next run.
 */
export async function sendRetoEmails(db: Db, now: Date, send: (emails: RetoEmail[]) => Promise<void>): Promise<{ reminders: number; finished: number; failed: number }> {
  const report = { reminders: 0, finished: 0, failed: 0 };
  const due: RetoEmail[] = [...await dueReminders(db, now), ...await dueFinishEmails(db, now)];
  for (let i = 0; i < due.length; i += BATCH) {
    const batch: RetoEmail[] = [];
    for (const e of due.slice(i, i + BATCH)) {
      const taken = e.kind === 'reminder'
        ? await db.query('update demo_profiles set reminded_day = $2 where user_id = $1 and email_updates and reminded_day is distinct from $2 returning user_id', [e.userId, e.day])
        : await db.query('update demo_profiles set finish_email_sent_at = $2 where user_id = $1 and email_updates and finish_email_sent_at is null returning user_id', [e.userId, now]);
      if (taken.length > 0) batch.push(e);
    }
    if (batch.length === 0) continue;
    try {
      await send(batch);
      for (const e of batch) report[e.kind === 'reminder' ? 'reminders' : 'finished'] += 1;
    } catch (err) {
      report.failed += batch.length;
      for (const e of batch) {
        await db.query(`update demo_profiles set ${e.kind === 'reminder' ? 'reminded_day' : 'finish_email_sent_at'} = null where user_id = $1`, [e.userId]);
      }
      console.error('[demo] reto emails', err instanceof Error ? err.message : err);
    }
  }
  return report;
}

/** The page behind «Dejar de recibir estos correos»: the button, or that it is done. */
export function emailsOffPage(done: boolean): string {
  const main = done
    ? '<h1>Hecho</h1><p>No te enviaremos más correos del reto. Tu cuenta y tu progreso siguen igual.</p><p><a href="/reto">Volver al reto</a></p>'
    : '<h1>¿Dejar de recibir los correos del reto?</h1><p>No te avisaremos los días que te falte ahorrar ni te mandaremos tu resultado. Puedes volver a activarlos en «Cómo funciona», dentro del reto.</p><form method="post"><button type="submit">Dejar de recibirlos</button></form>';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Correos del reto | N0Loss</title><style>body{margin:0;padding:48px 20px;background:#F2EEE5;color:#10160F;font:17px/1.6 Arial,Helvetica,sans-serif}main{max-width:480px;margin:0 auto;padding:28px;background:#fff;border-radius:20px}h1{margin:0 0 12px;font-size:24px;line-height:1.25}a{color:#2E6B45}button{padding:14px 26px;border:0;border-radius:999px;background:#10160F;color:#fff;font:bold 16px Arial,Helvetica,sans-serif;cursor:pointer}</style></head><body><main>${main}</main></body></html>`;
}
