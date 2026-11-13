import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../src/demo/db.js';

const dir = join(import.meta.dirname, '..', '..', '..', 'db', 'migrations');

describe('embedded migrations', () => {
  it('match the SQL files of db/migrations, in order and content', () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
    expect(MIGRATIONS.map(m => m.name)).toEqual(files);
    for (const m of MIGRATIONS) expect(m.sql).toBe(readFileSync(join(dir, m.name), 'utf8'));
  });
});
