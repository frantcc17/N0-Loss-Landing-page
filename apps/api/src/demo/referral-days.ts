// Valid invitations (the landing's waitlist and ranking): an invitation counts once the invited
// person completes REFERRAL_DAYS_REQUIRED different days of the reto. A day is complete when it has
// closed and the person saved that day; the payroll alone does not count, because it arrives by itself.
import type { Db } from './db.js';

/** Same number as REFERRAL_PERIODS_REQUIRED in apps/api/referrals.js (a test compares them). */
export const REFERRAL_DAYS_REQUIRED = 7;

/**
 * Records the completed days of every account, marks who reaches the required ones and gives the
 * Fundador edition numbers in order of arrival. Idempotent, and it catches up on days closed before.
 */
export async function recordChallengeDays(db: Db, now: Date): Promise<{ qualified: number }> {
  return db.transaction(async tx => {
    await tx.query(
      `insert into challenge_period_days (account_id, period_date, closed_at)
       select distinct p.user_id, c.start_date + (m.day - 1), $1::timestamptz
         from movements m
         join participants p on p.id = m.participant_id
         join cohorts c on c.id = p.cohort_id
         join close_runs r on r.cohort_id = c.id and r.day = m.day and r.status in ('db_done', 'chain_done')
        where p.user_id is not null and m.kind = 'deposit'
       on conflict (account_id, period_date) do nothing`,
      [now],
    );
    const qualified = await tx.query(
      `update account_users a set referral_qualified_at = $1
        where a.referral_qualified_at is null
          and (select count(*) from challenge_period_days d where d.account_id = a.id) >= $2
      returning a.id`,
      [now, REFERRAL_DAYS_REQUIRED],
    );
    const newcomers = await tx.query<{ id: number }>(
      `select a.id from account_users a join challenge_period_days d on d.account_id = a.id
        where a.founder_testnet_edition is null group by a.id order by min(d.period_date), a.id`,
    );
    // One by one: the sequence has to follow the order of arrival.
    for (const { id } of newcomers) {
      await tx.query("update account_users set founder_testnet_edition = nextval('founder_testnet_edition_seq') where id = $1 and founder_testnet_edition is null", [id]);
    }
    return { qualified: qualified.length };
  });
}
