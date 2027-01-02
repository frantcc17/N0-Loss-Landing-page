// Minimal database interface shared by the API and the keeper, with adapters
// for node-postgres (production) and PGlite (tests and local simulations).

// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- the ?raw declaration must travel with this module to the packages that compile it
/// <reference path="./assets.d.ts" />
import migration001 from '../../../../db/migrations/001_demo.sql?raw';
import migration002 from '../../../../db/migrations/002_chain.sql?raw';
import migration003 from '../../../../db/migrations/003_chain_jobs.sql?raw';
import migration008 from '../../../../db/migrations/008_league_from_day.sql?raw';
import migration009 from '../../../../db/migrations/009_reto_emails.sql?raw';
import migration004 from '../../../../db/migrations/004_idempotency.sql?raw';
import migration005 from '../../../../db/migrations/005_founder_pot.sql?raw';
import migration006 from '../../../../db/migrations/006_quarterly.sql?raw';
import migration007 from '../../../../db/migrations/007_habit.sql?raw';

export type Row = Record<string, unknown>;

export interface Db {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs `fn` in one transaction: everything commits or nothing does. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

interface PgClientLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  release(): void;
}
interface PgPoolLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  connect(): Promise<PgClientLike>;
}

/** Adapter for a node-postgres Pool. */
export function pgDb(pool: PgPoolLike): Db {
  return {
    async query<T extends Row>(sql: string, params: unknown[] = []) {
      return (await pool.query(sql, params)).rows as T[];
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const client = await pool.connect();
      const tx: Db = {
        async query<R extends Row>(sql: string, params: unknown[] = []) {
          return (await client.query(sql, params)).rows as R[];
        },
        transaction: inner => inner(tx),
      };
      try {
        await client.query('BEGIN');
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

interface PgliteLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  transaction<T>(fn: (tx: { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> }) => Promise<T>): Promise<T>;
}

/** Adapter for PGlite (Postgres compiled to WASM). */
export function pgliteDb(pg: PgliteLike): Db {
  const wrap = (q: PgliteLike['query']): Db['query'] =>
    async <T extends Row>(sql: string, params: unknown[] = []) => (await q(sql, params)).rows as T[];
  return {
    query: wrap(pg.query.bind(pg)),
    transaction<T>(fn: (tx: Db) => Promise<T>) {
      return pg.transaction(async inner => {
        const tx: Db = { query: wrap(inner.query.bind(inner)), transaction: nested => nested(tx) };
        return fn(tx);
      });
    },
  };
}

export interface Migration {
  name: string;
  sql: string;
}

/**
 * The SQL files of db/migrations, embedded at build time so the bundled API needs no file
 * access. Add new files here too; a test checks that this list matches the folder.
 */
export const MIGRATIONS: readonly Migration[] = [
  { name: '001_demo.sql', sql: migration001 },
  { name: '002_chain.sql', sql: migration002 },
  { name: '003_chain_jobs.sql', sql: migration003 },
  { name: '004_idempotency.sql', sql: migration004 },
  { name: '005_founder_pot.sql', sql: migration005 },
  { name: '006_quarterly.sql', sql: migration006 },
  { name: '007_habit.sql', sql: migration007 },
  { name: '008_league_from_day.sql', sql: migration008 },
  { name: '009_reto_emails.sql', sql: migration009 },
];

/** Applies the migrations in name order, once each. */
export async function applyMigrations(db: Db, migrations: readonly Migration[] = MIGRATIONS): Promise<string[]> {
  await db.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const applied = new Set((await db.query<{ name: string }>('select name from schema_migrations')).map(r => r.name));
  const newlyApplied: string[] = [];
  for (const { name, sql } of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (applied.has(name)) continue;
    await db.transaction(async tx => {
      for (const statement of splitStatements(sql)) await tx.query(statement);
      await tx.query('insert into schema_migrations (name) values ($1)', [name]);
    });
    newlyApplied.push(name);
  }
  return newlyApplied;
}

/** Splits a migration into statements (no semicolons inside strings or functions in our migrations). */
function splitStatements(sql: string): string[] {
  return sql
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map(s => s.trim())
    .filter(Boolean);
}
