// apply-schema.js — Aplica apps/api/schema.sql sobre DATABASE_URL.
// Uso: DATABASE_URL=... npm run db:schema
'use strict';

require('dotenv').config({ path: ['.env.local', '.env'] });

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');

  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'apps', 'api', 'schema.sql'), 'utf8');
    await client.query(sql);
    console.log('[schema] Esquema aplicado correctamente');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[schema] Error:', err.message);
  process.exit(1);
});
