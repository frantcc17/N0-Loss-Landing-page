// app.js — Backend N0Loss (Compatible con Express 5)
// Exporta la app sin escuchar en ningún puerto: en Vercel la ejecuta
// api/index.js como función serverless; en local la arranca server.js.
'use strict';

require('dotenv').config();

const crypto     = require('crypto');
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const rateLimit  = require('express-rate-limit');
const { body, query, validationResult } = require('express-validator');

const db = require('./db');
const mail = require('./mail');
const { isDisposableEmail } = require('./disposable-domains');
const { isStellarAddress } = require('./stellar');

const app    = express();
const router = express.Router();

// ---------------------------------------------------------------------
// TRUST PROXY
// ---------------------------------------------------------------------
app.set('trust proxy', 1);

// ---------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const publicOrigin = (() => {
  try { return new URL(process.env.PUBLIC_URL || 'https://n0loss.com').origin; } catch (_err) { return null; }
})();

function originMatches(origin, pattern) {
  if (pattern === origin) return true;
  if (pattern.includes('*')) {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`).test(origin);
  }
  return false;
}

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0) return callback(null, true);

    const cleanOrigin = origin.replace(/\/+$/, '');
    const ok = allowedOrigins.some(pattern => originMatches(cleanOrigin, pattern));

    if (ok) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Origen rechazado: ${origin}`);
      callback(new Error(`CORS: origen no permitido — ${origin}`));
    }
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
};

const isAllowedAccountOrigin = origin => {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (allowedOrigins.includes(cleanOrigin) || cleanOrigin === publicOrigin) return true;
  if (publicOrigin) {
    try {
      const configured = new URL(publicOrigin);
      const candidate = new URL(cleanOrigin);
      const hostAliases = new Set([configured.hostname, `www.${configured.hostname}`, configured.hostname.replace(/^www\./, '')]);
      if (candidate.protocol === configured.protocol && hostAliases.has(candidate.hostname)) return true;
    } catch (_err) {
      return false;
    }
  }
  return process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(cleanOrigin);
};

const accountCorsOptions = {
  ...corsOptions,
  credentials: true,
  origin: (origin, callback) => {
    if (!origin || isAllowedAccountOrigin(origin)) return callback(null, true);
    console.warn(`[CORS] Origen rechazado para cuentas: ${origin}`);
    return callback(new Error(`CORS: origen no permitido — ${origin}`));
  },
};

app.use(helmet());
app.use((req, res, next) => {
  const isAccountRoute = /^\/(?:api\/)?account\//.test(req.path);
  cors(isAccountRoute ? accountCorsOptions : corsOptions)(req, res, next);
});
app.use(express.json({ limit: '10kb' }));

const waitlistLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiadas solicitudes. Inténtalo en 15 minutos.' },
});

const investorsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiadas solicitudes. Inténtalo en 15 minutos.' },
});

// Comprobaciones de lista (reg paso 1): más permisivo que el alta.
const checkLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiadas comprobaciones. Inténtalo más tarde.' },
});

const affiliateCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiadas solicitudes. Inténtalo más tarde.' },
});

// Confirmación del email (doble opt-in).
const confirmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiados intentos. Inténtalo en 15 minutos.' },
});

const accountRegisterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiados intentos de registro. Inténtalo más tarde.' },
});

const accountLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Demasiados intentos de acceso. Inténtalo más tarde.' },
});

const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(globalLimiter);

// --- RUTAS DE LA API ---

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'n0loss-api', ts: new Date().toISOString() });
});

// Diagnóstico de la conexión: nombres de variables y esquema de la URL,
// nunca valores ni contraseñas.
router.get('/health/db', async (_req, res) => {
  const vars = Object.keys(process.env)
    .filter(k => /DATABASE|POSTGRES|PRISMA|PG/.test(k))
    .map(k => `${k} (${(process.env[k] || '').split('://')[0] || 'vacía'}://)`);
  try {
    await db.ensureSchema();
    const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM waitlist');
    res.json({ ok: true, using: db.urlVar, vars, waitlist: rows[0].count });
  } catch (err) {
    res.status(500).json({ ok: false, using: db.urlVar, vars, error: err.message });
  }
});

// Garantiza que las tablas existen antes de cualquier ruta que use la DB.
router.use(async (_req, res, next) => {
  try {
    await db.ensureSchema();
    next();
  } catch (err) {
    console.error('[DB] No se pudo preparar el esquema:', err.message);
    res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

const COUNT_CONFIRMED = 'SELECT COUNT(*)::int AS count FROM waitlist WHERE confirmed_at IS NOT NULL';

router.get('/waitlist/count', async (_req, res) => {
  try {
    const { rows } = await db.query(COUNT_CONFIRMED);
    res.json({ ok: true, count: rows[0].count });
  } catch (err) {
    console.error('[GET /waitlist/count]', err.message);
    res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

// ---------------------------------------------------------------------
// COMPROBACIÓN DE LISTA BLANCA (registro, reg paso 1)
// Normaliza el email IGUAL que el alta (normalizeEmail) para que casen
// mayúsculas y, en Gmail, los puntos y el "+alias".
// ---------------------------------------------------------------------
const checkValidation = [
  query('email').isEmail().normalizeEmail().withMessage('Email inválido'),
];

router.get('/waitlist/check', checkLimiter, checkValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, allowed: false, message: errors.array()[0].msg });
  }

  const email = req.query.email; // ya normalizado por el sanitizer

  try {
    const { rows } = await db.query(
      'SELECT 1 FROM waitlist WHERE email = $1 AND confirmed_at IS NOT NULL LIMIT 1',
      [email]
    );
    return res.json({ ok: true, allowed: rows.length > 0 });
  } catch (err) {
    console.error('[GET /waitlist/check]', err.message);
    return res.status(500).json({ ok: false, allowed: false, message: 'Error interno del servidor' });
  }
});

const DISPOSABLE_EMAIL_MESSAGE = 'Usa un email permanente: no aceptamos direcciones temporales o desechables.';
const notDisposable = value => {
  if (isDisposableEmail(value)) throw new Error(DISPOSABLE_EMAIL_MESSAGE);
  return true;
};

const waitlistValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido').bail().custom(notDisposable),
  // País y tramo son opcionales: los formularios de las guías solo piden el email.
  body('country').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
  body('size').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('source').optional().trim().isLength({ max: 100 }),
  // Código de invitación de quien compartió el enlace (?invita=CÓDIGO). Si no es válido, se ignora.
  body('invite').optional({ values: 'falsy' }).trim().toUpperCase(),
];

function getClientIp(req) {
  const raw = req.ip || (req.headers['x-forwarded-for'] || '').split(',')[0];
  const ip = (raw || '').trim();
  return ip || null;
}

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

// ---------------------------------------------------------------------
// INVITACIONES VÁLIDAS
// Una invitación cuenta cuando la persona invitada (r) ha confirmado su email,
// tiene cuenta y ha completado 7 días distintos del reto (referral_qualified_at).
// No cuentan los autorreferidos probables: misma IP que quien invita (w) y
// alta con menos de 24 h de diferencia.
// ---------------------------------------------------------------------
const REFERRAL_PERIODS_REQUIRED = 7;
const SELF_REFERRAL_WINDOW_HOURS = 24;
const NOT_SELF_REFERRAL_SQL = `NOT (r.ip_address IS NOT NULL AND r.ip_address = w.ip_address
  AND r.created_at BETWEEN w.created_at - INTERVAL '${SELF_REFERRAL_WINDOW_HOURS} hours'
                       AND w.created_at + INTERVAL '${SELF_REFERRAL_WINDOW_HOURS} hours')`;

// ¿El código pertenece a alguien que se dio de alta desde esta IP hace menos de 24 h?
async function isLikelySelfReferral(connection, code, ip) {
  if (!code || !ip) return false;
  const { rows } = await connection.query(
    `SELECT 1 FROM waitlist
     WHERE ref_code = $1 AND ip_address = $2::inet
       AND created_at > NOW() - make_interval(hours => $3)
     LIMIT 1`,
    [code, ip, SELF_REFERRAL_WINDOW_HOURS]
  );
  return rows.length > 0;
}

// Códigos de invitación: 8 caracteres sin los que se confunden (0/O, 1/I).
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REF_CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
const newRefCode = () => Array.from({ length: 8 }, () => REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)]).join('');
const newPublicAlias = () => `Invitador/a-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
const REFERRAL_EMBLEM_TIERS = [
  { maxPosition: 1, count: 25 },
  { maxPosition: 5, count: 15 },
  { maxPosition: 10, count: 10 },
  { maxPosition: 20, count: 7 },
  { maxPosition: 50, count: 5 },
  { maxPosition: 100, count: 3 },
  { maxPosition: 200, count: 2 },
  { maxPosition: Infinity, count: 1 },
];
const referralEmblemsForPosition = position =>
  REFERRAL_EMBLEM_TIERS.find(tier => position <= tier.maxPosition).count;
const REFERRAL_EMBLEM_CASE = `CASE ${
  REFERRAL_EMBLEM_TIERS.slice(0, -1)
    .map(tier => `WHEN position <= ${tier.maxPosition} THEN ${tier.count}`)
    .join(' ')
} ELSE ${REFERRAL_EMBLEM_TIERS[REFERRAL_EMBLEM_TIERS.length - 1].count} END`;

// Asigna un código propio a una alta confirmada (si aún no lo tiene) y lo devuelve.
async function ensureRefCode(id) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const { rows } = await db.query(
        `UPDATE waitlist SET ref_code = COALESCE(ref_code, $1) WHERE id = $2 RETURNING ref_code`,
        [newRefCode(), id]
      );
      return rows[0]?.ref_code || null;
    } catch (err) {
      if (err.code !== '23505') throw err; // código repetido: se reintenta con otro
    }
  }
  throw new Error('No se pudo generar un código de invitación único');
}

async function ensurePublicAlias(id) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const { rows } = await db.query(
        `UPDATE waitlist SET public_alias = COALESCE(public_alias, $1)
         WHERE id = $2
         RETURNING public_alias`,
        [newPublicAlias(), id]
      );
      if (!rows[0]?.public_alias) throw new Error(`No se pudo encontrar la cuenta ${id} para asignar el alias`);
      return rows[0].public_alias;
    } catch (err) {
      if (err.code === '23505' && err.constraint === 'idx_waitlist_public_alias') continue;
      throw err;
    }
  }
  throw new Error('No se pudo generar un alias público único');
}
const CONFIRM_HOURS = 48;   // validez del enlace de confirmación
const RESEND_MINUTES = 2;   // tiempo mínimo entre dos correos de confirmación al mismo email
const AFFILIATE_CODE_COOLDOWN_MINUTES = 15;
const ACCOUNT_SESSION_DAYS = 30;
const ACCOUNT_COOKIE = 'n0loss_session';
const scrypt = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => {
    if (err) reject(err);
    else resolve(key);
  });
});

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function passwordMatches(password, storedHash) {
  const [algorithm, saltHex, hashHex] = String(storedHash || '').split('$');
  if (algorithm !== 'scrypt' || !/^[a-f0-9]{32}$/.test(saltHex) || !/^[a-f0-9]{128}$/.test(hashHex)) {
    return false;
  }
  const derived = await scrypt(password, Buffer.from(saltHex, 'hex'));
  return crypto.timingSafeEqual(derived, Buffer.from(hashHex, 'hex'));
}

function getSessionToken(req) {
  const cookie = (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(`${ACCOUNT_COOKIE}=`));
  return cookie ? cookie.slice(ACCOUNT_COOKIE.length + 1) : null;
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${ACCOUNT_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ACCOUNT_SESSION_DAYS * 24 * 60 * 60}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${ACCOUNT_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

async function createAccountSession(accountId, res, connection = db) {
  const token = crypto.randomBytes(32).toString('base64url');
  await connection.query('DELETE FROM account_sessions WHERE expires_at <= NOW()');
  await connection.query(
    `INSERT INTO account_sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + make_interval(days => $3))`,
    [accountId, sha256(token), ACCOUNT_SESSION_DAYS]
  );
  setSessionCookie(res, token);
}

async function getAccountForSession(req) {
  const token = getSessionToken(req);
  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  const { rows } = await db.query(
    `SELECT a.id, a.email, a.waitlist_id, w.ref_code
     FROM account_sessions s
     JOIN account_users a ON a.id = s.account_id
     JOIN waitlist w ON w.id = a.waitlist_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND a.email_confirmed_at IS NOT NULL
     LIMIT 1`,
    [sha256(token)]
  );
  return rows[0] || null;
}

const affiliateCodeValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
];

router.post('/waitlist/affiliate-code', affiliateCodeLimiter, affiliateCodeValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  const email = req.body.email;
  const genericMessage = 'Si el email está confirmado en la lista, te enviaremos allí tu código de afiliado. Revisa también la carpeta de spam; puedes solicitarlo de nuevo en 15 minutos.';

  try {
    const { rows: eligible } = await db.query(
      'SELECT id FROM waitlist WHERE email = $1 AND confirmed_at IS NOT NULL LIMIT 1',
      [email]
    );
    if (!eligible.length) {
      return res.status(202).json({ ok: true, message: genericMessage });
    }

    const id = eligible[0].id;
    const code = await ensureRefCode(id);
    if (!code) throw new Error('No se pudo recuperar el código de afiliado');

    const { rows } = await db.query(
      `UPDATE waitlist
       SET affiliate_code_sent_at = NOW()
       WHERE id = $1
         AND (affiliate_code_sent_at IS NULL
              OR affiliate_code_sent_at < NOW() - make_interval(mins => $2))
       RETURNING id, email, affiliate_code_sent_at`,
      [id, AFFILIATE_CODE_COOLDOWN_MINUTES]
    );
    if (!rows.length) {
      return res.status(202).json({ ok: true, message: genericMessage });
    }

    try {
      await mail.sendEmail({ to: rows[0].email, ...mail.affiliateCodeEmail(code) });
    } catch (err) {
      await db.query(
        'UPDATE waitlist SET affiliate_code_sent_at = NULL WHERE id = $1 AND affiliate_code_sent_at = $2',
        [id, rows[0].affiliate_code_sent_at]
      );
      console.error('[POST /waitlist/affiliate-code] Error enviando el código:', err.message);
      return res.status(502).json({
        ok: false,
        message: 'No se pudo enviar el correo ahora. Inténtalo de nuevo más tarde.',
      });
    }

    return res.status(202).json({ ok: true, message: genericMessage });
  } catch (err) {
    console.error('[POST /waitlist/affiliate-code]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

const accountRegisterValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido').bail().custom(notDisposable),
  body('password').isString().isLength({ min: 12, max: 128 }).withMessage('La contraseña debe tener entre 12 y 128 caracteres.'),
  body('invite').optional({ values: 'falsy' }).trim().toUpperCase().matches(REF_CODE_RE).withMessage('El código de referido no es válido.'),
  body('privacyAccepted').isBoolean().custom(value => value === true).withMessage('Debes aceptar la política de privacidad para crear una cuenta.'),
];

router.post('/account/register', accountRegisterLimiter, accountRegisterValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  const email = req.body.email;
  const invite = req.body.invite || null;
  const ip = getClientIp(req);
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(token);
  const passwordHash = await hashPassword(req.body.password);
  let connection;
  let accountId;

  try {
    connection = await db.connect();
    await connection.query('BEGIN');

    let { rows: waitlistRows } = await connection.query(
      'SELECT id, confirmed_at, referred_by FROM waitlist WHERE email = $1 FOR UPDATE',
      [email]
    );
    let waitlist = waitlistRows[0] || null;
    let referralToApply = null;
    const emailVerified = Boolean(waitlist?.confirmed_at);

    if (!emailVerified && !invite) {
      await connection.query('ROLLBACK');
      return res.status(422).json({
        ok: false,
        message: 'Este email no está confirmado en la lista de espera. Necesitas un código de referido para registrarte.',
      });
    }

    if (invite) {
      const { rows: referrers } = await connection.query(
        'SELECT id FROM waitlist WHERE ref_code = $1 AND confirmed_at IS NOT NULL LIMIT 1',
        [invite]
      );
      if (!referrers.length || (waitlist && Number(referrers[0].id) === Number(waitlist.id)) ||
          await isLikelySelfReferral(connection, invite, ip)) {
        await connection.query('ROLLBACK');
        return res.status(422).json({ ok: false, message: 'El código de referido no es válido.' });
      }

      if (waitlist) {
        referralToApply = invite;
      } else {
        const inserted = await connection.query(
          `INSERT INTO waitlist (email, country, deposit_size, source, referred_by, ip_address)
           VALUES ($1, 'ND', 'ND', 'account_signup', $2, $3)
           RETURNING id, confirmed_at, referred_by`,
          [email, invite, ip]
        );
        waitlist = inserted.rows[0];
      }
    }

    if (!waitlist) {
      throw new Error('No se pudo asociar la cuenta a la lista de espera');
    }

    const { rows: accountRows } = await connection.query(
      'SELECT id, email_confirmed_at, confirm_sent_at FROM account_users WHERE email = $1 FOR UPDATE',
      [email]
    );
    const existingAccount = accountRows[0] || null;

    if (existingAccount?.email_confirmed_at) {
      await connection.query('ROLLBACK');
      return res.status(409).json({ ok: false, message: 'Ya existe una cuenta con ese email. Inicia sesión.' });
    }

    if (!existingAccount && referralToApply) {
      await connection.query(
        'UPDATE waitlist SET referred_by = COALESCE(referred_by, $1) WHERE id = $2',
        [referralToApply, waitlist.id]
      );
    }

    if (existingAccount) {
      accountId = existingAccount.id;
      if (existingAccount.confirm_sent_at &&
          new Date(existingAccount.confirm_sent_at).getTime() > Date.now() - RESEND_MINUTES * 60 * 1000) {
        await connection.query('COMMIT');
        return res.status(202).json({
          ok: true,
          pending: true,
          message: 'Si el registro está pendiente, ya hemos enviado un enlace de confirmación. Revisa tu email y la carpeta de spam.',
        });
      }
      await connection.query(
        `UPDATE account_users
         SET confirm_token_hash = $1, confirm_sent_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [tokenHash, accountId]
      );
    } else {
      const inserted = await connection.query(
        `INSERT INTO account_users
           (waitlist_id, email, password_hash, privacy_consent_at, email_confirmed_at, confirm_token_hash, confirm_sent_at)
         VALUES ($1, $2, $3, NOW(), NULL, $4, NOW())
         RETURNING id`,
        [waitlist.id, email, passwordHash, tokenHash]
      );
      accountId = inserted.rows[0].id;
    }

    await connection.query('COMMIT');
    try {
      await mail.sendEmail({ to: email, ...mail.accountConfirmationEmail(token) });
    } catch (err) {
      await db.query('UPDATE account_users SET confirm_sent_at = NULL WHERE id = $1 AND confirm_token_hash = $2', [accountId, tokenHash]);
      console.error('[POST /account/register] Error enviando la confirmación:', err.message);
      return res.status(502).json({ ok: false, message: 'No se pudo enviar el correo de confirmación. Inténtalo de nuevo más tarde.' });
    }
    return res.status(202).json({
      ok: true,
      pending: true,
      message: 'Te hemos enviado un enlace para confirmar tu email y activar la cuenta. Revisa también la carpeta de spam.',
    });
  } catch (err) {
    if (connection) {
      try { await connection.query('ROLLBACK'); } catch (rollbackErr) {
        console.error('[POST /account/register] Error al cancelar la transacción:', rollbackErr.message);
      }
    }
    if (err.code === '23505') {
      return res.status(409).json({ ok: false, message: 'Ya existe una cuenta con ese email. Inicia sesión o confirma tu email.' });
    }
    console.error('[POST /account/register]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo crear la cuenta. Inténtalo de nuevo más tarde.' });
  } finally {
    connection?.release();
  }
});

const accountLoginValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email o contraseña incorrectos.'),
  body('password').isString().isLength({ min: 1, max: 128 }).withMessage('Email o contraseña incorrectos.'),
];

router.post('/account/login', accountLoginLimiter, accountLoginValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: 'Email o contraseña incorrectos.' });
  }

  try {
    const { rows } = await db.query(
      'SELECT id, password_hash, email_confirmed_at FROM account_users WHERE email = $1 LIMIT 1',
      [req.body.email]
    );
    if (!rows.length || !await passwordMatches(req.body.password, rows[0].password_hash)) {
      return res.status(401).json({ ok: false, message: 'Email o contraseña incorrectos.' });
    }
    if (!rows[0].email_confirmed_at) {
      return res.status(403).json({ ok: false, message: 'Confirma tu email desde el enlace que te enviamos antes de iniciar sesión.' });
    }

    await createAccountSession(rows[0].id, res);
    return res.json({ ok: true, authenticated: true, message: 'Has iniciado sesión.' });
  } catch (err) {
    console.error('[POST /account/login]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo iniciar sesión. Inténtalo de nuevo más tarde.' });
  }
});

const accountConfirmValidation = [
  body('token').isString().trim().isLength({ min: 20, max: 100 }).withMessage('El enlace de confirmación no es válido.'),
];

router.post('/account/confirm', confirmLimiter, accountConfirmValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  let connection;
  try {
    connection = await db.connect();
    await connection.query('BEGIN');
    const { rows } = await connection.query(
      `UPDATE account_users
       SET email_confirmed_at = NOW(), confirm_token_hash = NULL, confirm_sent_at = NULL, updated_at = NOW()
       WHERE confirm_token_hash = $1
         AND email_confirmed_at IS NULL
         AND confirm_sent_at > NOW() - make_interval(hours => $2)
       RETURNING id, waitlist_id, email`,
      [sha256(req.body.token), CONFIRM_HOURS]
    );
    if (!rows.length) {
      await connection.query('ROLLBACK');
      return res.status(410).json({ ok: false, message: 'El enlace no es válido o ha caducado. Vuelve a registrarte para solicitar otro.' });
    }

    const account = rows[0];
    await connection.query(
      'UPDATE waitlist SET confirmed_at = COALESCE(confirmed_at, NOW()) WHERE id = $1',
      [account.waitlist_id]
    );
    await connection.query('COMMIT');

    const refCode = await ensureRefCode(account.waitlist_id);
    await createAccountSession(account.id, res);
    try {
      await mail.sendEmail({ to: account.email, ...mail.accountWelcomeEmail(refCode) });
    } catch (err) {
      console.error('[POST /account/confirm] Error enviando la bienvenida:', err.message);
    }
    return res.json({ ok: true, authenticated: true, message: 'Email confirmado. Tu cuenta está activa.' });
  } catch (err) {
    if (connection) {
      try { await connection.query('ROLLBACK'); } catch (rollbackErr) {
        console.error('[POST /account/confirm] Error al cancelar la transacción:', rollbackErr.message);
      }
    }
    console.error('[POST /account/confirm]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo confirmar el email. Inténtalo de nuevo más tarde.' });
  } finally {
    connection?.release();
  }
});

router.get('/account/me', async (req, res) => {
  try {
    const account = await getAccountForSession(req);
    if (!account) return res.json({ ok: true, authenticated: false, email: null, ref_code: null });
    const refCode = account.ref_code || await ensureRefCode(account.waitlist_id);
    const { rows } = await db.query(
      `SELECT (SELECT COUNT(*)::int FROM challenge_period_days WHERE account_id = $1) AS days,
              (SELECT founder_testnet_edition FROM account_users WHERE id = $1) AS founder_edition`,
      [account.id]
    );
    return res.json({
      ok: true,
      authenticated: true,
      email: account.email,
      ref_code: refCode,
      challenge_days: rows[0].days,
      challenge_days_required: REFERRAL_PERIODS_REQUIRED,
      founder_edition: rows[0].founder_edition,
    });
  } catch (err) {
    console.error('[GET /account/me]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo consultar la sesión.' });
  }
});

// ---------------------------------------------------------------------
// RETO DE TESTNET: registra que la persona ha cerrado un periodo hoy.
// Cuenta como máximo un periodo por día natural (hora peninsular), aunque la
// demo local permita cerrar varios seguidos. Al llegar a 7 días distintos,
// sus invitaciones pasan a contar para quien la invitó.
// ---------------------------------------------------------------------
router.post('/account/challenge/period', checkLimiter, async (req, res) => {
  try {
    const account = await getAccountForSession(req);
    if (!account) return res.status(401).json({ ok: false, message: 'Inicia sesión para registrar tu día del reto.' });

    await db.query(
      `INSERT INTO challenge_period_days (account_id, period_date)
       VALUES ($1, (NOW() AT TIME ZONE 'Europe/Madrid')::date)
       ON CONFLICT (account_id, period_date) DO NOTHING`,
      [account.id]
    );
    const { rows } = await db.query(
      'SELECT COUNT(*)::int AS days FROM challenge_period_days WHERE account_id = $1',
      [account.id]
    );
    const days = rows[0].days;
    if (days >= REFERRAL_PERIODS_REQUIRED) {
      await db.query(
        'UPDATE account_users SET referral_qualified_at = COALESCE(referral_qualified_at, NOW()) WHERE id = $1',
        [account.id]
      );
    }
    // Fundador: número de edición en orden de llegada al primer día cerrado.
    // nextval solo se evalúa si la fila aún no tiene edición, así que no se gastan números.
    await db.query(
      `UPDATE account_users SET founder_testnet_edition = nextval('founder_testnet_edition_seq')
       WHERE id = $1 AND founder_testnet_edition IS NULL`,
      [account.id]
    );
    const { rows: founderRows } = await db.query(
      'SELECT founder_testnet_edition AS edition FROM account_users WHERE id = $1',
      [account.id]
    );
    return res.json({
      ok: true,
      challenge_days: days,
      challenge_days_required: REFERRAL_PERIODS_REQUIRED,
      qualified: days >= REFERRAL_PERIODS_REQUIRED,
      founder_edition: founderRows[0].edition,
    });
  } catch (err) {
    console.error('[POST /account/challenge/period]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo registrar el día del reto.' });
  }
});

router.post('/account/logout', async (req, res) => {
  const token = getSessionToken(req);
  try {
    if (token && /^[A-Za-z0-9_-]{40,50}$/.test(token)) {
      await db.query('DELETE FROM account_sessions WHERE token_hash = $1', [sha256(token)]);
    }
    clearSessionCookie(res);
    return res.json({ ok: true, authenticated: false });
  } catch (err) {
    console.error('[POST /account/logout]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo cerrar la sesión.' });
  }
});

// Alta en la lista de espera con doble opt-in: se guarda sin confirmar y se
// envía un enlace de confirmación. Si el email ya estaba pendiente, se
// actualizan sus datos y se reenvía el enlace (como mucho cada 2 minutos).
router.post('/waitlist', waitlistLimiter, waitlistValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      ok: false,
      message: errors.array()[0].msg,
      errors: errors.array(),
    });
  }

  const { email, country, size, source } = req.body;
  const ip = getClientIp(req);
  const token = crypto.randomBytes(32).toString('base64url');

  try {
    // Un autorreferido probable se ignora en silencio: el alta sigue adelante sin invitación.
    let invite = REF_CODE_RE.test(req.body.invite || '') ? req.body.invite : null;
    if (invite && await isLikelySelfReferral(db, invite, ip)) invite = null;
    const { rows } = await db.query(
      `INSERT INTO waitlist (email, country, deposit_size, source, ip_address, confirm_token_hash, confirm_sent_at, referred_by)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), $8)
       ON CONFLICT (email) DO UPDATE SET
         country = CASE WHEN EXCLUDED.country = 'ND' THEN waitlist.country ELSE EXCLUDED.country END,
         deposit_size = CASE WHEN EXCLUDED.deposit_size = 'ND' THEN waitlist.deposit_size ELSE EXCLUDED.deposit_size END,
         source = waitlist.source,          -- se conserva el origen de la primera alta
         referred_by = COALESCE(waitlist.referred_by, EXCLUDED.referred_by),
         ip_address = EXCLUDED.ip_address,
         confirm_token_hash = EXCLUDED.confirm_token_hash,
         confirm_sent_at = NOW()
       WHERE waitlist.confirmed_at IS NULL
         AND (waitlist.confirm_sent_at IS NULL
              OR waitlist.confirm_sent_at < NOW() - make_interval(mins => $7))
       RETURNING id`,
      [email, country || 'ND', size || 'ND', source || 'landing_waitlist', ip, sha256(token), RESEND_MINUTES, invite]
    );

    if (rows.length === 0) {
      // No se insertó ni se actualizó: o ya está confirmado, o acabamos de enviarle el correo.
      const { rows: existing } = await db.query(
        'SELECT confirmed_at FROM waitlist WHERE email = $1',
        [email]
      );
      if (existing[0]?.confirmed_at) {
        return res.status(409).json({
          ok: false,
          message: 'Este email ya está registrado en la lista de espera.',
        });
      }
      return res.status(202).json({
        ok: true,
        pending: true,
        message: 'Ya te hemos enviado el correo de confirmación hace un momento. Revisa tu bandeja de entrada y la carpeta de spam.',
      });
    }

    try {
      await mail.sendEmail({ to: email, ...mail.confirmationEmail(token) });
    } catch (err) {
      console.error('[POST /waitlist] Error enviando la confirmación:', err.message);
      // Permite reintentar al momento.
      await db.query('UPDATE waitlist SET confirm_sent_at = NULL WHERE id = $1', [rows[0].id]);
      return res.status(502).json({
        ok: false,
        message: 'No hemos podido enviarte el correo de confirmación. Inténtalo de nuevo en unos minutos.',
      });
    }

    return res.status(202).json({
      ok: true,
      pending: true,
      message: `Te hemos enviado un correo a ${email}. Abre el enlace para confirmar tu email y entrar en la lista de espera.`,
    });
  } catch (err) {
    console.error('[POST /waitlist]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

// Confirmación del email. La página /confirmar envía el token con un POST al
// pulsar el botón, para que los antivirus que abren los enlaces de los
// correos no confirmen el alta por su cuenta.
const confirmValidation = [
  body('token').isString().trim().isLength({ min: 20, max: 100 }).withMessage('Enlace no válido'),
];

router.post('/waitlist/confirm', confirmLimiter, confirmValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, status: 'invalid', message: errors.array()[0].msg });
  }

  const tokenHash = sha256(req.body.token);

  try {
    const { rows } = await db.query(
      `UPDATE waitlist SET confirmed_at = NOW()
       WHERE confirm_token_hash = $1
         AND confirmed_at IS NULL
         AND confirm_sent_at > NOW() - make_interval(hours => $2)
       RETURNING id, email`,
      [tokenHash, CONFIRM_HOURS]
    );

    if (rows.length === 0) {
      const { rows: found } = await db.query(
        'SELECT id, confirmed_at FROM waitlist WHERE confirm_token_hash = $1',
        [tokenHash]
      );
      if (found[0]?.confirmed_at) {
        const refCode = await ensureRefCode(found[0].id);
        return res.json({ ok: true, status: 'already', message: 'Tu email ya estaba confirmado.', ref_code: refCode });
      }
      if (found.length) {
        return res.status(410).json({
          ok: false,
          status: 'expired',
          message: 'El enlace ha caducado. Vuelve a apuntarte y te enviaremos uno nuevo.',
        });
      }
      return res.status(404).json({
        ok: false,
        status: 'invalid',
        message: 'El enlace no es válido. Comprueba que lo has copiado entero o vuelve a apuntarte.',
      });
    }

    const refCode = await ensureRefCode(rows[0].id);

    // La bienvenida no condiciona la confirmación: si falla, queda en los logs.
    try {
      await mail.sendEmail({ to: rows[0].email, ...mail.welcomeEmail(refCode) });
    } catch (err) {
      console.error('[POST /waitlist/confirm] Error enviando la bienvenida:', err.message);
    }

    const { rows: countRows } = await db.query(COUNT_CONFIRMED);
    return res.json({
      ok: true,
      status: 'confirmed',
      message: 'Tu email está confirmado. Ya estás en la lista de espera.',
      waitlist_count: countRows[0].count,
      ref_code: refCode,
    });
  } catch (err) {
    console.error('[POST /waitlist/confirm]', err.message);
    return res.status(500).json({ ok: false, status: 'error', message: 'Error interno del servidor' });
  }
});

// ---------------------------------------------------------------------
// INVITACIONES: posición en la cola de la beta
// La cola se ordena por invitaciones válidas y, a igualdad, por fecha de
// confirmación. Solo se devuelven cifras, nunca datos de otras personas.
// ---------------------------------------------------------------------
const referralValidation = [
  query('code').trim().toUpperCase().matches(REF_CODE_RE).withMessage('Código no válido'),
];

router.get('/waitlist/referral', checkLimiter, referralValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  try {
    const { rows } = await db.query(
      `WITH confirmed AS (
         SELECT w.id, w.ref_code, w.confirmed_at,
                (SELECT COUNT(*) FROM waitlist r
                  JOIN account_users ra ON ra.waitlist_id = r.id AND ra.referral_qualified_at IS NOT NULL
                  WHERE r.referred_by = w.ref_code AND r.confirmed_at IS NOT NULL
                    AND ${NOT_SELF_REFERRAL_SQL}) AS invited
         FROM waitlist w
         WHERE w.confirmed_at IS NOT NULL
       ),
       ranked AS (
         SELECT id, ref_code, invited,
                ROW_NUMBER() OVER (ORDER BY invited DESC, confirmed_at ASC) AS position
         FROM confirmed
       )
       SELECT invited::int, position::int, (SELECT COUNT(*) FROM confirmed)::int AS total,
              COALESCE((
                SELECT SUM(a.emblem_count)
                FROM referral_emblem_awards a
                WHERE a.participant_id = ranked.id
              ), 0)::int AS emblems_accumulated
       FROM ranked WHERE ref_code = $1`,
      [req.query.code]
    );
    if (!rows.length) return res.status(404).json({ ok: false, message: 'No encontramos ese código.' });
    return res.json({ ok: true, ...rows[0] });
  } catch (err) {
    console.error('[GET /waitlist/referral]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

router.get('/waitlist/referral-ranking', async (_req, res) => {
  try {
    const { rows } = await db.query(
      `WITH month_bounds AS (
         SELECT date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid') AS month_start
       ),
       eligible AS (
         SELECT w.id, w.confirmed_at, w.created_at, COUNT(r.id)::int AS invited
         FROM month_bounds b
         JOIN waitlist w
           ON w.confirmed_at IS NOT NULL AND w.ref_code IS NOT NULL
         JOIN waitlist r
           ON r.referred_by = w.ref_code
          AND r.confirmed_at IS NOT NULL
          AND ${NOT_SELF_REFERRAL_SQL}
         -- Cuenta en el mes en que la persona invitada completa su séptimo día del reto.
         JOIN account_users ra
           ON ra.waitlist_id = r.id
          AND ra.referral_qualified_at >= (b.month_start AT TIME ZONE 'Europe/Madrid')
          AND ra.referral_qualified_at < ((b.month_start + INTERVAL '1 month') AT TIME ZONE 'Europe/Madrid')
         GROUP BY w.id, w.confirmed_at, w.created_at
         HAVING COUNT(r.id) > 0
       ),
       ranked AS (
         SELECT id, ROW_NUMBER() OVER (
                  ORDER BY invited DESC, confirmed_at ASC, created_at ASC, id ASC
                ) AS position,
                invited,
                COUNT(*) OVER () AS total
         FROM eligible
       )
       SELECT id, position::int, invited, total::int
       FROM ranked
       WHERE position <= 10
       ORDER BY position`
    );
    const entries = await Promise.all(rows.map(async row => ({
      position: row.position,
      alias: await ensurePublicAlias(row.id),
      invited: row.invited,
      total: row.total,
      emblems_this_month: referralEmblemsForPosition(row.position),
    })));
    res.set('Cache-Control', 'public, max-age=300');
    return res.json({
      ok: true,
      entries,
      total: entries.length ? entries[0].total : 0,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[GET /waitlist/referral-ranking]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudo cargar el ranking de referidos.' });
  }
});

router.get('/cron/settle-referral-emblems', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, message: 'No autorizado' });
  }

  try {
    const { rows: periodRows } = await db.query(
      `SELECT (date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')
               - INTERVAL '1 month')::date AS period_start`
    );
    const periodStart = periodRows[0].period_start;
    const result = await db.query(
      `WITH month_bounds AS (
         SELECT date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid') AS month_start
       ),
       eligible AS (
         SELECT w.id, w.confirmed_at, w.created_at, COUNT(r.id)::int AS invited
         FROM month_bounds b
         JOIN waitlist w
           ON w.confirmed_at IS NOT NULL AND w.ref_code IS NOT NULL
         JOIN waitlist r
           ON r.referred_by = w.ref_code
          AND r.confirmed_at IS NOT NULL
          AND ${NOT_SELF_REFERRAL_SQL}
         -- Cuenta en el mes en que la persona invitada completa su séptimo día del reto.
         JOIN account_users ra
           ON ra.waitlist_id = r.id
          AND ra.referral_qualified_at >= ((b.month_start - INTERVAL '1 month') AT TIME ZONE 'Europe/Madrid')
          AND ra.referral_qualified_at < (b.month_start AT TIME ZONE 'Europe/Madrid')
         GROUP BY w.id, w.confirmed_at, w.created_at
         HAVING COUNT(r.id) > 0
       ),
       ranked AS (
         SELECT id, ROW_NUMBER() OVER (
                  ORDER BY invited DESC, confirmed_at ASC, created_at ASC, id ASC
                ) AS position
         FROM eligible
       )
       INSERT INTO referral_emblem_awards (participant_id, period_start, position, emblem_count)
       SELECT ranked.id,
              (b.month_start - INTERVAL '1 month')::date,
              ranked.position::int,
              ${REFERRAL_EMBLEM_CASE}
       FROM ranked
       CROSS JOIN month_bounds b
       ON CONFLICT (participant_id, period_start) DO NOTHING`
    );

    console.log(`[GET /cron/settle-referral-emblems] ${result.rowCount} asignaciones para ${periodStart}`);
    return res.json({ ok: true, period_start: periodStart, awarded: result.rowCount });
  } catch (err) {
    console.error('[GET /cron/settle-referral-emblems]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudieron asignar los emblemas mensuales.' });
  }
});

// ---------------------------------------------------------------------
// RECORDATORIO ÚNICO A QUIEN NO CONFIRMA (Vercel Cron, una vez al día)
// Vercel envía "Authorization: Bearer <CRON_SECRET>" si la variable existe.
// A cada alta sin confirmar de más de 24 h (y menos de 14 días) se le manda
// un solo recordatorio con un enlace nuevo; reminder_sent_at evita repetirlo.
// ---------------------------------------------------------------------
const REMINDER_BATCH = 100; // máximo de Resend por envío por lotes

router.get('/cron/reminders', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, message: 'No autorizado' });
  }

  try {
    const { rows } = await db.query(
      `SELECT id, email FROM waitlist
       WHERE confirmed_at IS NULL
         AND reminder_sent_at IS NULL
         AND confirm_sent_at IS NOT NULL
         AND confirm_sent_at < NOW() - INTERVAL '24 hours'
         AND created_at > NOW() - INTERVAL '14 days'
       ORDER BY created_at
       LIMIT $1`,
      [REMINDER_BATCH]
    );
    if (!rows.length) return res.json({ ok: true, sent: 0 });

    // Primero se guarda el enlace nuevo y la marca de recordatorio; si el envío
    // falla, se quita la marca para reintentarlo al día siguiente.
    const items = rows.map(r => ({ ...r, token: crypto.randomBytes(32).toString('base64url') }));
    for (const item of items) {
      await db.query(
        `UPDATE waitlist SET confirm_token_hash = $1, confirm_sent_at = NOW(), reminder_sent_at = NOW()
         WHERE id = $2 AND confirmed_at IS NULL`,
        [sha256(item.token), item.id]
      );
    }
    try {
      await mail.sendBatch(items.map(item => ({ to: item.email, ...mail.reminderEmail(item.token) })));
    } catch (err) {
      await db.query('UPDATE waitlist SET reminder_sent_at = NULL WHERE id = ANY($1::int[])', [items.map(i => i.id)]);
      throw err;
    }

    console.log(`[GET /cron/reminders] Recordatorios enviados: ${items.length}`);
    return res.json({ ok: true, sent: items.length });
  } catch (err) {
    console.error('[GET /cron/reminders]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

// Borra de forma diaria los registros de la lista que no llegaron a confirmar.
const WAITLIST_RETENTION_DAYS = 30;
const WAITLIST_CLEANUP_BATCH = 500;
const WAITLIST_RETENTION_START = '2026-11-07T15:32:00Z';

router.get('/cron/cleanup-waitlist', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, message: 'No autorizado' });
  }

  try {
    const { rowCount } = await db.query(
      `WITH expired AS (
         SELECT id
         FROM waitlist
         WHERE confirmed_at IS NULL
           AND created_at >= $1::timestamptz
           AND COALESCE(confirm_sent_at, created_at) < NOW() - make_interval(days => $2)
           AND (
             confirm_sent_at IS NULL
             OR confirm_sent_at < NOW() - make_interval(days => $2)
           )
         ORDER BY created_at
         LIMIT $3
       )
       DELETE FROM waitlist AS w
       USING expired
       WHERE w.id = expired.id`,
      [WAITLIST_RETENTION_START, WAITLIST_RETENTION_DAYS, WAITLIST_CLEANUP_BATCH]
    );

    console.log(`[GET /cron/cleanup-waitlist] Altas pendientes eliminadas: ${rowCount}`);
    return res.json({ ok: true, deleted: rowCount });
  } catch (err) {
    console.error('[GET /cron/cleanup-waitlist]', err.message);
    return res.status(500).json({ ok: false, message: 'No se pudieron eliminar las altas caducadas.' });
  }
});

// ---------------------------------------------------------------------
// VINCULAR WALLET A LA BETA (puerta REAL en servidor)
// El frontend llama aquí tras crear la smart account. Aquí la regla
// "el correo debe estar en la lista" se aplica de verdad; el check de
// reg1 es solo UX y se puede saltar desde la consola.
// ---------------------------------------------------------------------
const linkValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  // Smart account con passkey: dirección de contrato Stellar (C…, 56 caracteres).
  body('smartAccount').trim().toUpperCase()
    .custom(value => isStellarAddress(value, ['C'])).withMessage('Dirección de smart account inválida: debe ser una dirección de contrato Stellar (C…).'),
  // Owner opcional: cuenta Stellar (G…) o contrato (C…).
  body('owner').optional({ values: 'falsy' }).trim().toUpperCase()
    .custom(value => isStellarAddress(value, ['G', 'C'])).withMessage('Dirección de owner inválida: debe ser una dirección Stellar (G… o C…).'),
];

router.post('/beta/link-wallet', waitlistLimiter, linkValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  const { email, smartAccount, owner } = req.body;

  try {
    const { rows: wl } = await db.query(
      'SELECT 1 FROM waitlist WHERE email = $1 AND confirmed_at IS NOT NULL LIMIT 1',
      [email]
    );
    if (wl.length === 0) {
      return res.status(403).json({ ok: false, message: 'Correo no autorizado para la beta.' });
    }

    const { rows } = await db.query(
      `INSERT INTO beta_accounts (email, smart_account, owner)
       VALUES ($1, $2, $3)
       ON CONFLICT (smart_account) DO NOTHING
       RETURNING id`,
      [email, smartAccount, owner || null]
    );

    return res.status(201).json({ ok: true, linked: rows.length > 0 });
  } catch (err) {
    console.error('[POST /beta/link-wallet]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

// ---------------------------------------------------------------------
// PATROCINADORES (tabla "investors" por compatibilidad con datos previos)
// ---------------------------------------------------------------------
const investorsValidation = [
  body('company').trim().notEmpty().isLength({ max: 200 }).withMessage('Empresa requerida'),
  body('contact').trim().notEmpty().isLength({ max: 200 }).withMessage('Persona de contacto requerida'),
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  // Keep legacy values accepted for cached pages and previously shared forms.
  body('reason').trim().isIn([
    'Aportación a la bolsa de premios',
    'Retos patrocinados',
    'Bóveda propia',
    'Capital protegido',
    'Apoyo a retos de ahorro',
    'Contribución a las ligas',
    'Oferta para un futuro catálogo',
    'Otra propuesta',
  ])
    .withMessage('Tipo de patrocinio inválido'),
  body('country').trim().notEmpty().isLength({ max: 10 }).withMessage('País requerido'),
  body('amount').trim().isLength({ max: 100 }),
  body('message').optional().trim().isLength({ max: 2000 }),
];

router.post('/investors', investorsLimiter, investorsValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      ok: false,
      message: errors.array()[0].msg,
      errors: errors.array(),
    });
  }

  const { company, contact, email, reason, country, amount, message } = req.body;
  const ip = getClientIp(req);

  try {
    const { rows } = await db.query(
      `INSERT INTO investors (company, contact_name, email, reason, country, amount, message, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, created_at`,
      [company, contact, email, reason, country, amount || 'Por definir', message || '', ip]
    );

    return res.status(201).json({
      ok: true,
      message: 'Solicitud recibida. Te contactaremos pronto.',
      id: rows[0].id,
    });
  } catch (err) {
    console.error('[POST /investors]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

// ---------------------------------------------------------------------
// DEMO DEL RETO (SPEC.md). Código TypeScript empaquetado en dist/demo.cjs por
// scripts/build-demo-api.mjs durante el build de Vercel. Si el paquete no existe
// (desarrollo local sin build), la landing funciona igual, sin rutas de la demo.
// ---------------------------------------------------------------------
try {
  const { createDemoApp } = require('./dist/demo.cjs');
  router.use(createDemoApp({
    pool: db,
    env: process.env,
    authenticate: async req => {
      const account = await getAccountForSession(req);
      return account ? { userId: Number(account.id), email: account.email } : null;
    },
  }));
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND' || !String(err.message).includes('demo.cjs')) throw err;
  console.warn('[Demo] dist/demo.cjs no existe: ejecuta "pnpm build" para activar las rutas de la demo.');
}

// En Vercel las peticiones llegan como /api/...; en local se sirve
// también sin prefijo para no romper llamadas antiguas.
app.use('/api', router);
app.use('/', router);

// --- 404 (Express 5) ---
app.use('/*splat', (_req, res) => {
  res.status(404).json({ ok: false, message: 'Ruta no encontrada' });
});

// --- CONTROLADOR GLOBAL DE ERRORES ---
app.use((err, _req, res, _next) => {
  if (err && /^CORS:/.test(err.message)) {
    return res.status(403).json({ ok: false, message: 'Origen no permitido' });
  }
  console.error('[Error global]', err.message);
  res.status(500).json({ ok: false, message: 'Error interno del servidor' });
});

app.locals.allowedOrigins = allowedOrigins;

module.exports = app;
