// Minimal database interface shared by the API and the keeper, with adapters
// for node-postgres (production) and PGlite (tests and local simulations).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', '..', '..', 'db', 'migrations');

/** Applies the SQL files of db/migrations in name order, once each. */
export async function applyMigrations(db: Db, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  await db.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const applied = new Set((await db.query<{ name: string }>('select name from schema_migrations')).map(r => r.name));
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    await db.transaction(async tx => {
      for (const statement of splitStatements(sql)) await tx.query(statement);
      await tx.query('insert into schema_migrations (name) values ($1)', [file]);
    });
    newlyApplied.push(file);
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
