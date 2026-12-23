// Joint start and badges (params v4, SPEC.md "Cohorte de enero" and "Estrellas e insignias").
// Who starts before `demo.scheduledStart` reserves a place in the cohort of that date: the profile
// exists, but nothing moves until the cohort's first day. On that day the nightly close sends each
// reservation «Hoy empieza tu reto». Embajador goes to whoever invited a participant once that
// participant has complied `badges.embajadorMonths` months.

import type { Params } from '@n0loss/league-engine';
import type { Db } from './db.js';
import { CURRENT_PARAMS_VERSION, loadParams } from './params.js';
import { addDays, localDate, localMidnight } from './time.js';

/** At most this many start emails per nightly run; the rest go on the next run. */
const START_EMAILS_PER_RUN = 300;
/** Days after a cohort's start in which a missed start email is still sent. */
const START_EMAIL_GRACE_DAYS = 2;

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "1 de enero" from 2027-01-01. */
export function spanishDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d ?? 1} de ${MONTHS_ES[(m ?? 1) - 1] ?? ''}`;
}

/** Start date of a cohort joined at `now`: today, or the joint start while it is still ahead. */
export function startDateFor(params: Params, now: Date): string {
  const today = localDate(now, params.demo.timezone);
  const scheduled = params.demo.scheduledStart;
  return scheduled !== undefined && scheduled > today ? scheduled : today;
}

/** Has the cohort's first day begun at `now`? */
export function hasStarted(cohort: { startDate: string }, params: Params, now: Date): boolean {
  return localDate(now, params.demo.timezone) >= cohort.startDate;
}

/**
 * Public counter of the homepage: confirmed accounts with a place in the joint start. Once the
 * start date has passed (or with no joint start) there is nothing to count and `startsOn` is null.
 */
export async function reservationCount(db: Db, now: Date, version = CURRENT_PARAMS_VERSION): Promise<{ startsOn: string | null; count: number }> {
  const params = loadParams(version);
  const scheduled = params.demo.scheduledStart;
  if (scheduled === undefined || localDate(now, params.demo.timezone) >= scheduled) return { startsOn: null, count: 0 };
  const rows = await db.query<{ n: string | number }>(
    `select count(*) as n
       from participants p
       join cohorts c on c.id = p.cohort_id
       join account_users a on a.id = p.user_id
      where c.start_date = $1 and p.user_id is not null and a.email_confirmed_at is not null`,
    [scheduled],
  );
  return { startsOn: scheduled, count: Number(rows[0]?.n ?? 0) };
}

export interface StartEmail {
  userId: number;
  email: string;
  startDate: string;
}

/** Reservations whose cohort starts today (or started up to two days ago) and have no start email yet. */
export async function dueStartEmails(db: Db, now: Date, timeZone: string): Promise<StartEmail[]> {
  const today = localDate(now, timeZone);
  const rows = await db.query<{ user_id: string | number; email: string; start_date: string | Date; started_at: string | Date }>(
    `select d.user_id, a.email, c.start_date::text as start_date, d.started_at
       from demo_profiles d
       join cohorts c on c.id = d.cohort_id
       join account_users a on a.id = d.user_id
      where d.start_email_sent_at is null and not c.closed
        and c.start_date <= $1::date and c.start_date >= $2::date
      order by d.user_id
      limit ${START_EMAILS_PER_RUN}`,
    [today, addDays(today, -START_EMAIL_GRACE_DAYS)],
  );
  // Only who joined before the cohort's first day reserved a place; the others started on it.
  return rows
    .map(r => ({ userId: Number(r.user_id), email: r.email, startDate: String(r.start_date).slice(0, 10), startedAt: new Date(r.started_at) }))
    .filter(r => r.startedAt < localMidnight(r.startDate, timeZone))
    .map(({ userId, email, startDate }) => ({ userId, email, startDate }));
}

/**
 * Sends «Hoy empieza tu reto» to each due reservation, once: the mark goes in before sending, so a
 * retry never sends twice; a failed send clears it for the next run.
 */
export async function sendStartEmails(db: Db, now: Date, send: (email: StartEmail) => Promise<void>, version = CURRENT_PARAMS_VERSION): Promise<{ sent: number; failed: number }> {
  const params = loadParams(version);
  let sent = 0;
  let failed = 0;
  for (const due of await dueStartEmails(db, now, params.demo.timezone)) {
    const taken = await db.query('update demo_profiles set start_email_sent_at = $2 where user_id = $1 and start_email_sent_at is null returning user_id', [due.userId, now]);
    if (taken.length === 0) continue;
    try {
      await send(due);
      sent += 1;
    } catch (err) {
      failed += 1;
      await db.query('update demo_profiles set start_email_sent_at = null where user_id = $1', [due.userId]);
      console.error('[demo] start email', err instanceof Error ? err.message : err);
    }
  }
  return { sent, failed };
}

/**
 * Embajador: whoever invited a participant of this cohort (the invitee's waitlist entry carries the
 * inviter's ref_code) gets one badge per invitee who has complied `months` months. Idempotent.
 */
export async function awardEmbajadorBadges(db: Db, cohortId: string, months: number, now: Date): Promise<number> {
  const rows = await db.query(
    `insert into badges (user_id, badge, source_user_id, awarded_at)
     select inviter.id, 'embajador', p.user_id, $3
       from participants p
       join account_users a on a.id = p.user_id
       join waitlist w on w.id = a.waitlist_id
       join waitlist iw on iw.ref_code = w.referred_by
       join account_users inviter on inviter.waitlist_id = iw.id
      where p.cohort_id = $1 and p.user_id is not null and w.referred_by is not null and inviter.id <> p.user_id
        and (select count(*) from month_results m where m.participant_id = p.id and m.complied) >= $2
     on conflict (user_id, badge, source_user_id) do nothing
     returning id`,
    [cohortId, months, now],
  );
  return rows.length;
}

/** Badges of a user: Fundador (from the participant's achievement) and how many Embajador. */
export async function badgesOf(db: Db, userId: number, achievements: readonly string[]): Promise<{ fundador: boolean; embajador: number }> {
  const rows = await db.query<{ n: string | number }>("select count(*) as n from badges where user_id = $1 and badge = 'embajador'", [userId]);
  return { fundador: achievements.includes('founder'), embajador: Number(rows[0]?.n ?? 0) };
}
