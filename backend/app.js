// app.js — Backend N0Loss (Compatible con Express 5)
// Exporta la app sin escuchar en ningún puerto: en Vercel la ejecuta
// api/index.js como función serverless; en local la arranca server.js.
'use strict';

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const rateLimit  = require('express-rate-limit');
const { body, query, validationResult } = require('express-validator');

const db = require('./db');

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

app.use(helmet());
app.use(cors(corsOptions));
app.options('/*splat', cors(corsOptions));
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

router.get('/waitlist/count', async (_req, res) => {
  try {
    const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM waitlist');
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
      'SELECT 1 FROM waitlist WHERE email = $1 LIMIT 1',
      [email]
    );
    return res.json({ ok: true, allowed: rows.length > 0 });
  } catch (err) {
    console.error('[GET /waitlist/check]', err.message);
    return res.status(500).json({ ok: false, allowed: false, message: 'Error interno del servidor' });
  }
});

const waitlistValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('country').trim().notEmpty().isLength({ max: 100 }).withMessage('País requerido'),
  body('size').trim().notEmpty().isLength({ max: 50 }).withMessage('Rango de depósito requerido'),
  body('source').optional().trim().isLength({ max: 100 }),
];

function getClientIp(req) {
  const raw = req.ip || (req.headers['x-forwarded-for'] || '').split(',')[0];
  const ip = (raw || '').trim();
  return ip || null;
}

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

  try {
    const { rows } = await db.query(
      `INSERT INTO waitlist (email, country, deposit_size, source, ip_address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, created_at`,
      [email, country, size, source || 'landing_waitlist', ip]
    );

    const { rows: countRows } = await db.query(
      'SELECT COUNT(*)::int AS count FROM waitlist'
    );

    return res.status(201).json({
      ok: true,
      message: '¡Gracias! Ya estás en la lista de espera de N0Loss.',
      id: rows[0].id,
      email: rows[0].email,
      waitlist_count: countRows[0].count,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        ok: false,
        message: 'Este email ya está registrado en la lista de espera.',
      });
    }
    console.error('[POST /waitlist]', err.message);
    return res.status(500).json({ ok: false, message: 'Error interno del servidor' });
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
  body('smartAccount').trim().matches(/^0x[a-fA-F0-9]{40}$/).withMessage('Dirección de smart account inválida'),
  body('owner').optional({ nullable: true }).trim().matches(/^0x[a-fA-F0-9]{40}$/).withMessage('Dirección de owner inválida'),
];

router.post('/beta/link-wallet', waitlistLimiter, linkValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ ok: false, message: errors.array()[0].msg });
  }

  const { email, smartAccount, owner } = req.body;

  try {
    const { rows: wl } = await db.query(
      'SELECT 1 FROM waitlist WHERE email = $1 LIMIT 1',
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
      [email, smartAccount.toLowerCase(), owner ? owner.toLowerCase() : null]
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
  body('reason').trim().isIn(['Capital protegido', 'Pago directo de premios'])
    .withMessage('Tipo de patrocinio inválido'),
  body('country').trim().notEmpty().isLength({ max: 10 }).withMessage('País requerido'),
  body('amount').trim().notEmpty().isLength({ max: 100 }).withMessage('Importe requerido'),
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
      [company, contact, email, reason, country, amount, message || '', ip]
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
