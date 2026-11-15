// sessions.js — La sesión caduca a los 30 días de inactividad (SPEC.md, «Reglas»: «La sesión
// caduca a los 30 días de inactividad»). Con actividad, se renueva como mucho una vez al día:
// si quedan menos de 29 días, vuelve a 30 y la cookie se reemite.

'use strict';

const SESSION_DAYS = 30;

/**
 * Renueva la sesión del token si está viva y lleva al menos un día sin renovarse.
 * @param {(sql: string, params?: unknown[]) => Promise<{ rows: any[] }>} query
 * @param {string} tokenHash sha256 del token, como se guarda en account_sessions
 * @returns {Promise<boolean>} true si se ha renovado (hay que reemitir la cookie)
 */
async function slideSession(query, tokenHash, now = new Date()) {
  const { rows } = await query(
    `UPDATE account_sessions SET expires_at = $2::timestamptz + make_interval(days => $3)
      WHERE token_hash = $1 AND expires_at > $2::timestamptz
        AND expires_at < $2::timestamptz + make_interval(days => $3 - 1)
      RETURNING id`,
    [tokenHash, now, SESSION_DAYS]
  );
  return rows.length > 0;
}

module.exports = { SESSION_DAYS, slideSession };
