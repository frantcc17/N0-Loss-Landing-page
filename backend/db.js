// db.js — Pool de conexiones PostgreSQL
// En producción la base de datos es Prisma Postgres (Vercel Marketplace), que
// inyecta DATABASE_URL (postgres://...). Al correr como función serverless
// mantenemos el pool pequeño y no matamos el proceso si falla la conexión:
// cada petición devolverá 500 y el error quedará en los logs de Vercel.
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// La integración de Vercel puede crear la URL con otro nombre (POSTGRES_URL,
// o con prefijo). Usamos DATABASE_URL si es postgres://; si no, la primera
// variable cuyo valor sea una URL postgres://.
const isPgUrl = v => /^postgres(ql)?:\/\//.test(v || '');
const dbUrlVar = isPgUrl(process.env.DATABASE_URL)
  ? 'DATABASE_URL'
  : Object.keys(process.env).sort().find(k => isPgUrl(process.env[k]));
const dbUrl = dbUrlVar && process.env[dbUrlVar];

const pool = new Pool(
  dbUrl
    ? {
        connectionString: dbUrl,
        // Prisma Postgres (y la mayoría de proveedores gestionados) requieren SSL.
        ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 10_000,
      }
    : {
        host:     process.env.DB_HOST     || 'localhost',
        port:     Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME     || 'n0loss',
        user:     process.env.DB_USER,
        password: process.env.DB_PASSWORD,
      }
);

pool.on('error', (err) => {
  console.error('[DB] Error inesperado en el pool:', err.message);
});

// Crea las tablas si no existen (schema.sql es idempotente). Se ejecuta una
// vez por instancia; si falla, se reintenta en la siguiente petición.
let schemaReady = null;
pool.ensureSchema = function ensureSchema() {
  if (!schemaReady) {
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    schemaReady = pool.query(sql).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
};

pool.urlVar = dbUrlVar || null;

module.exports = pool;
