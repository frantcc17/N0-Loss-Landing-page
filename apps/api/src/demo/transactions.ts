// Public list of the testnet transactions of the reto (/transacciones). It shows what the chain
// already makes public: never emails, aliases, participant ids or amounts.
import type { JobKind } from './chain.js';
import type { Db } from './db.js';

/** Who is behind a transaction: a participant's own operation, the team's accounts or an automatic process. */
export type TransactionOrigin = 'people' | 'team' | 'auto';

export const TRANSACTIONS_PAGE = 25;

/** Operations of an account of the reto. The rest (accounts, vaults, closes, maintenance) runs by itself. */
export const PARTICIPANT_KINDS: readonly JobKind[] = ['mint', 'burn', 'vault_deposit', 'vault_withdraw', 'claim'];

export interface TransactionsView {
  totals: { people: number; team: number; auto: number; savings: number };
  items: { id: string; kind: string; origin: TransactionOrigin; league: number | null; at: string | null; tx: string }[];
  /** Cursor of the next page, or null at the end. */
  next: string | null;
}

// A job names its participant or its cohort in the payload; the maintenance of the contracts, neither.
const SOURCE = `
  select j.id, j.kind, j.tx_hash, j.done_at, c.seq as league,
         case when not (j.kind = any($1::text[])) then 'auto' when p.excluded_from_prizes then 'team' else 'people' end as origin
    from chain_jobs j
    left join participants p on p.id::text = j.payload->>'participantId'
    left join cohorts c on c.id::text = coalesce(p.cohort_id::text, j.payload->>'cohortId')
   where j.status = 'done' and j.tx_hash is not null and j.tx_hash <> ''`;

export async function listTransactions(db: Db, filter: { origin?: unknown; before?: unknown } = {}): Promise<TransactionsView> {
  const origin = filter.origin === 'people' || filter.origin === 'team' || filter.origin === 'auto' ? filter.origin : null;
  const before = typeof filter.before === 'string' && /^\d{1,15}$/.test(filter.before) ? filter.before : null;
  const totals = (await db.query<{ people: number; team: number; auto: number; savings: number }>(
    `select count(*) filter (where origin = 'people')::int as people, count(*) filter (where origin = 'team')::int as team,
            count(*) filter (where origin = 'auto')::int as auto,
            count(*) filter (where origin = 'people' and kind = 'vault_deposit')::int as savings from (${SOURCE}) t`,
    [PARTICIPANT_KINDS],
  ))[0];
  const rows = await db.query(
    `select * from (${SOURCE}) t where ($2::text is null or origin = $2) and ($3::bigint is null or id < $3::bigint) order by id desc limit ${TRANSACTIONS_PAGE + 1}`,
    [PARTICIPANT_KINDS, origin, before],
  );
  const page = rows.slice(0, TRANSACTIONS_PAGE);
  return {
    totals: { people: Number(totals?.people ?? 0), team: Number(totals?.team ?? 0), auto: Number(totals?.auto ?? 0), savings: Number(totals?.savings ?? 0) },
    items: page.map(r => ({
      id: String(r.id), kind: String(r.kind), origin: r.origin as TransactionOrigin, league: r.league === null ? null : Number(r.league),
      at: r.done_at === null ? null : new Date(String(r.done_at instanceof Date ? r.done_at.toISOString() : r.done_at)).toISOString(), tx: String(r.tx_hash),
    })),
    next: rows.length > TRANSACTIONS_PAGE ? String(page.at(-1)?.id) : null,
  };
}
