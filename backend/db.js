// db.js — Pool de conexiones PostgreSQL
// En producción la base de datos es Prisma Postgres (Vercel Marketplace), que
// inyecta DATABASE_URL (postgres://...). Al correr como función serverless
// mantenemos el pool pequeño y no matamos el proceso si falla la conexión:
// cada petición devolverá 500 y el error quedará en los logs de Vercel.
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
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

module.exports = pool;
