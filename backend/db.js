// db.js — Pool de conexiones PostgreSQL
// En producción la base de datos es Neon (Vercel Marketplace), que inyecta
// DATABASE_URL apuntando a su pooler. Al correr como función serverless
// mantenemos el pool pequeño y no matamos el proceso si falla la conexión:
// cada petición devolverá 500 y el error quedará en los logs de Vercel.
const { Pool } = require('pg');

const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        // Neon (y la mayoría de proveedores gestionados) requieren SSL.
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

module.exports = pool;
