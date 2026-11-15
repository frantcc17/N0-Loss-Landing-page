// rate-limit-store.js — Almacén compartido de express-rate-limit en Postgres (SPEC.md,
// «Seguridad»: en funciones sin servidor un contador en memoria apenas protege, porque cada
// instancia lleva el suyo). Una fila por clave (prefijo del limitador + IP) con sus aciertos
// y el momento en que se reinicia la ventana.

'use strict';

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS rate_limits (
  key      TEXT PRIMARY KEY,
  hits     INT NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
)`;

class PostgresRateLimitStore {
  /**
   * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>, prefix: string, now?: () => Date }} options
   */
  constructor({ query, prefix, now = () => new Date() }) {
    this.query = query;
    this.prefix = prefix;
    this.now = now;
    this.windowMs = 60_000;
    this.localKeys = false;
    this.ready = null;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  ensureTable() {
    this.ready ??= this.query(CREATE_TABLE).catch(err => {
      this.ready = null;
      throw err;
    });
    return this.ready;
  }

  async increment(key) {
    await this.ensureTable();
    const now = this.now();
    const resetAt = new Date(now.getTime() + this.windowMs);
    const { rows } = await this.query(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES ($1, 1, $3)
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.reset_at <= $2 THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= $2 THEN $3 ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`,
      [this.prefix + key, now, resetAt]
    );
    // De vez en cuando se borran las ventanas caducadas, para que la tabla no crezca.
    if (Math.random() < 0.01) await this.query('DELETE FROM rate_limits WHERE reset_at < $1', [new Date(now.getTime() - 3_600_000)]);
    return { totalHits: Number(rows[0].hits), resetTime: new Date(rows[0].reset_at) };
  }

  async decrement(key) {
    await this.ensureTable();
    await this.query('UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = $1', [this.prefix + key]);
  }

  async resetKey(key) {
    await this.ensureTable();
    await this.query('DELETE FROM rate_limits WHERE key = $1', [this.prefix + key]);
  }
}

module.exports = { PostgresRateLimitStore, CREATE_TABLE };
