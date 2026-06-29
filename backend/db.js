// db.js — Pool de conexiones PostgreSQL
const { Pool } = require('pg');

const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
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

pool.connect()
  .then(client => {
    console.log('[DB] Conectado a PostgreSQL correctamente');
    client.release();
  })
  .catch(err => {
    console.error('[DB] Error al conectar con PostgreSQL:', err.message);
    process.exit(1);
  });

module.exports = pool;
