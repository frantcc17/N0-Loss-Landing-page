// db.js — Pool de conexiones PostgreSQL
const { Pool } = require('pg');

const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        // Railway Postgres (y la mayoría de proveedores gestionados)
        // requieren SSL. Lo activamos siempre que haya DATABASE_URL,
        // no solo en NODE_ENV=production, para que también funcione
        // si despliegas con NODE_ENV sin definir.
        ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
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
