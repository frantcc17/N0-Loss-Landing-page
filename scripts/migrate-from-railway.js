// migrate-from-railway.js — Copia los datos de Postgres (Railway) a Neon (Vercel).
//
// Uso:
//   SOURCE_DATABASE_URL=<url pública de Railway> \
//   DATABASE_URL=<url de Neon>                     \
//   npm run db:migrate            # simulación: solo muestra qué haría
//   npm run db:migrate -- --apply # copia de verdad
//
// - Aplica backend/schema.sql en el destino antes de copiar.
// - Copia fila a fila conservando los id, sin duplicar (ON CONFLICT DO NOTHING),
//   así que se puede relanzar sin problema.
// - Ajusta las secuencias SERIAL al máximo id copiado.
'use strict';

require('dotenv').config({ path: ['.env.local', '.env'] });

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const TABLES = ['waitlist', 'investors', 'beta_accounts'];
const APPLY = process.argv.includes('--apply');

function connect(url) {
  return new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
}

async function tableColumns(client, table) {
  const { rows } = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [table]
  );
  return rows.map(r => r.column_name);
}

async function main() {
  const sourceUrl = process.env.SOURCE_DATABASE_URL;
  const targetUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!sourceUrl) throw new Error('Falta SOURCE_DATABASE_URL (Railway)');
  if (!targetUrl) throw new Error('Falta DATABASE_URL (Neon)');
  if (sourceUrl === targetUrl) throw new Error('Origen y destino son la misma base de datos');

  const source = connect(sourceUrl);
  const target = connect(targetUrl);
  await source.connect();
  await target.connect();

  try {
    if (APPLY) {
      const schema = fs.readFileSync(path.join(__dirname, '..', 'backend', 'schema.sql'), 'utf8');
      await target.query(schema);
      console.log('[migrate] Esquema aplicado en destino');
    }

    for (const table of TABLES) {
      const srcCols = await tableColumns(source, table);
      if (srcCols.length === 0) {
        console.log(`[migrate] ${table}: no existe en origen, se omite`);
        continue;
      }

      const { rows } = await source.query(`SELECT * FROM ${table} ORDER BY id`);
      console.log(`[migrate] ${table}: ${rows.length} filas en origen (columnas: ${srcCols.join(', ')})`);
      if (!APPLY) continue;

      const dstCols = await tableColumns(target, table);
      const missing = srcCols.filter(c => !dstCols.includes(c));
      if (missing.length) {
        throw new Error(`${table}: columnas del origen que no existen en destino: ${missing.join(', ')}. Añádelas a schema.sql.`);
      }

      await target.query('BEGIN');
      let inserted = 0;
      try {
        const colList = srcCols.join(', ');
        const params = srcCols.map((_, i) => `$${i + 1}`).join(', ');
        const sql = `INSERT INTO ${table} (${colList}) VALUES (${params}) ON CONFLICT DO NOTHING`;
        for (const row of rows) {
          const res = await target.query(sql, srcCols.map(c => row[c]));
          inserted += res.rowCount;
        }
        await target.query(
          `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 0) + 1, false)`,
          [table]
        );
        await target.query('COMMIT');
      } catch (err) {
        await target.query('ROLLBACK');
        throw err;
      }

      const { rows: [{ count }] } = await target.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
      console.log(`[migrate] ${table}: ${inserted} insertadas, ${count} filas ahora en destino`);
    }

    if (!APPLY) console.log('\n[migrate] Simulación terminada. Relanza con --apply para copiar.');
  } finally {
    await source.end();
    await target.end();
  }
}

main().catch((err) => {
  console.error('[migrate] Error:', err.message);
  process.exit(1);
});
