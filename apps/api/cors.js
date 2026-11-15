// cors.js — Qué orígenes pueden llamar a la API (SPEC.md, «Seguridad»: orígenes CORS
// explícitos, nada de comodines del tipo *.vercel.app).
//
// Se permite:
//   - una petición sin cabecera Origin (curl, cron, navegación);
//   - el propio sitio que sirve la API (mismo host: n0loss.com o la URL de un despliegue de Vercel);
//   - PUBLIC_URL y su variante con o sin «www»;
//   - los orígenes exactos de CORS_ORIGINS;
//   - localhost fuera de producción.
// Cualquier patrón con «*» en CORS_ORIGINS se ignora y se avisa en el log.

'use strict';

function parseAllowedOrigins(value, warn = () => {}) {
  return String(value || '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .filter(o => {
      if (o.includes('*')) {
        warn(`[CORS] Se ignora el comodín «${o}»: los orígenes tienen que ser explícitos.`);
        return false;
      }
      return true;
    });
}

function hostAliases(hostname) {
  const bare = hostname.replace(/^www\./, '');
  return new Set([bare, `www.${bare}`]);
}

/**
 * @param {string | undefined} origin  cabecera Origin de la petición
 * @param {{ allowed: string[], requestHost?: string, publicOrigin?: string | null, production: boolean }} ctx
 */
function isAllowedOrigin(origin, ctx) {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, '');
  let candidate;
  try {
    candidate = new URL(clean);
  } catch (_err) {
    return false;
  }
  if (ctx.allowed.includes(clean)) return true;
  // El mismo sitio que sirve la API (incluidos los despliegues de vista previa de Vercel).
  if (ctx.requestHost && candidate.host === ctx.requestHost) return true;
  if (ctx.publicOrigin) {
    try {
      const configured = new URL(ctx.publicOrigin);
      if (candidate.protocol === configured.protocol && hostAliases(configured.hostname).has(candidate.hostname)) return true;
    } catch (_err) {
      // PUBLIC_URL mal configurada: no añade nada.
    }
  }
  return !ctx.production && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(clean);
}

/** Host con el que llegó la petición, detrás del proxy de Vercel. */
function requestHostOf(req) {
  const forwarded = req.headers['x-forwarded-host'];
  const host = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.headers.host;
  return host ? String(host).split(',')[0].trim() : undefined;
}

module.exports = { parseAllowedOrigins, isAllowedOrigin, requestHostOf };
