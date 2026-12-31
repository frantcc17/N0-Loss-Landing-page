// referrals.js — Invitaciones de la lista de espera: la condición que descarta las
// autoinvitaciones y las cifras de un código (válidas, registradas, puesto y emblemas).
'use strict';

const SELF_REFERRAL_WINDOW_HOURS = 24;
// Días distintos del reto, con ahorro, que completa la persona invitada para que la invitación cuente.
const REFERRAL_PERIODS_REQUIRED = 7;

// «r» es la persona invitada y «w» quien invita: misma IP en menos de 24 h no cuenta.
const NOT_SELF_REFERRAL_SQL = `NOT (r.ip_address IS NOT NULL AND r.ip_address = w.ip_address
  AND r.created_at BETWEEN w.created_at - INTERVAL '${SELF_REFERRAL_WINDOW_HOURS} hours'
                       AND w.created_at + INTERVAL '${SELF_REFERRAL_WINDOW_HOURS} hours')`;

// Cifras de un código ($1). Solo números: nunca quién es cada persona invitada.
const REFERRAL_STATS_SQL = `WITH confirmed AS (
         SELECT w.id, w.ref_code, w.confirmed_at,
                (SELECT COUNT(*) FROM waitlist r
                  JOIN account_users ra ON ra.waitlist_id = r.id AND ra.referral_qualified_at IS NOT NULL
                  WHERE r.referred_by = w.ref_code AND r.confirmed_at IS NOT NULL
                    AND ${NOT_SELF_REFERRAL_SQL}) AS invited,
                -- Registradas: confirmaron su email con el enlace, aunque aún no cuenten como válidas.
                (SELECT COUNT(*) FROM waitlist r
                  WHERE r.referred_by = w.ref_code AND r.confirmed_at IS NOT NULL
                    AND ${NOT_SELF_REFERRAL_SQL}) AS registered
         FROM waitlist w
         WHERE w.confirmed_at IS NOT NULL
       ),
       ranked AS (
         SELECT id, ref_code, invited, registered,
                ROW_NUMBER() OVER (ORDER BY invited DESC, confirmed_at ASC) AS position
         FROM confirmed
       )
       SELECT invited::int, registered::int, position::int, (SELECT COUNT(*) FROM confirmed)::int AS total,
              COALESCE((
                SELECT SUM(a.emblem_count)
                FROM referral_emblem_awards a
                WHERE a.participant_id = ranked.id
              ), 0)::int AS emblems_accumulated
       FROM ranked WHERE ref_code = $1`;

module.exports = { REFERRAL_PERIODS_REQUIRED, SELF_REFERRAL_WINDOW_HOURS, NOT_SELF_REFERRAL_SQL, REFERRAL_STATS_SQL };
