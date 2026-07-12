// server.js — Backend N0Loss (Compatible con Express 5)
// server.js — Backend N0Loss (Compatible con Express 5)
'use strict';

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const rateLimit  = require('express-rate-limit');
const { body, validationResult } = require('express-validator');

const db = require('./db');

const app  = express();
const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------------
// TRUST PROXY
// Railway (y la mayoría de PaaS) exponen la app detrás de un proxy
// inverso. Sin esto, express-rate-limit lanza un error de validación
// en cuanto detecta la cabecera X-Forwarded-For y responde 500 a TODO,
// incluida /waitlist — es la causa más probable de que el registro
// "no funcione" en producción aunque funcione en local.
// ---------------------------------------------------------------------
app.set('trust proxy', 1);

// ---------------------------------------------------------------------
// CORS
// Lee los orígenes permitidos desde CORS_ORIGINS (separados por comas).
// Además de la lista exacta, admite patrones con "*" (por ejemplo
// "https://*.vercel.app") para no tener que añadir cada preview de
// Vercel a mano.
// ---------------------------------------------------------------------
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim().replace(/\/+$/, '')) // sin espacios ni barra final
  .filter(Boolean);

function originMatches(origin, pattern) {
  if (pattern === origin) return true;
  if (pattern.includes('*')) {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&') // escapa regex excepto *
      .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`).test(origin);
  }
  return false;
}

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true); // curl/Postman/health checks sin Origin
    if (allowedOrigins.length === 0) return callback(null, true); // sin lista = no restringe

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

// CONFIGURACIÓN DE CORS PRE-FLIGHT COMPATIBLE CON EXPRESS 5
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

const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(globalLimiter);

// --- RUTAS DE LA API ---

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'n0loss-api', ts: new Date().toISOString() });
});

app.get('/waitlist/count', async (_req, res) => {
  try {
    const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM waitlist');
    res.json({ ok: true, count: rows[0].count });
  } catch (err) {
    console.error('[GET /waitlist/count]', err.message);
    res.status(500).json({ ok: false, message: 'Error interno del servidor' });
  }
});

const waitlistValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('country').trim().notEmpty().isLength({ max: 100 }).withMessage('País requerido'),
  body('size').trim().notEmpty().isLength({ max: 50 }).withMessage('Rango de depósito requerido'),
  body('source').optional().trim().isLength({ max: 100 }),
];

// Extrae una única IP válida (IPv4/IPv6) para la columna INET.
// req.ip ya viene resuelta correctamente gracias a "trust proxy",
// pero por si acaso llega una cabecera con varias IPs separadas por
// comas (proxies encadenados), nos quedamos solo con la primera.
function getClientIp(req) {
  const raw = req.ip || (req.headers['x-forwarded-for'] || '').split(',')[0];
  const ip = (raw || '').trim();
  return ip || null;
}

app.post('/waitlist', waitlistLimiter, waitlistValidation, async (req, res) => {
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
// INVERSORES / PROVEEDORES DE LIQUIDEZ / PATROCINADORES
// Tabla separada de "waitlist" (misma base de datos, categoría distinta).
// Ver formulario #collab-form en el frontend: sigue abriendo el mailto
// como hasta ahora, y en paralelo guarda una copia aquí.
// ---------------------------------------------------------------------
const investorsValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('reason').trim().isIn(['Proveedor de liquidez', 'Patrocinador', 'Inversor'])
    .withMessage('Motivo inválido'),
  body('country').trim().notEmpty().isLength({ max: 10 }).withMessage('País requerido'),
  body('amount').trim().notEmpty().isLength({ max: 100 }).withMessage('Cantidad requerida'),
  body('message').trim().notEmpty().isLength({ max: 2000 }).withMessage('Mensaje requerido'),
];

app.post('/investors', investorsLimiter, investorsValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      ok: false,
      message: errors.array()[0].msg,
      errors: errors.array(),
    });
  }

  const { email, reason, country, amount, message } = req.body;
  const ip = getClientIp(req);

  try {
    const { rows } = await db.query(
      `INSERT INTO investors (email, reason, country, amount, message, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, created_at`,
      [email, reason, country, amount, message, ip]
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

// --- MANEJO DE RUTAS NO ENCONTRADAS (404) COMPATIBLE CON EXPRESS 5 ---
app.use('/*splat', (_req, res) => {
  res.status(404).json({ ok: false, message: 'Ruta no encontrada' });
});

// --- CONTROLADOR GLOBAL DE ERRORES ---
// Incluye los errores de CORS (Error lanzado en corsOptions.origin),
// que si no se capturan aquí también acaban como 500 genéricos.
app.use((err, _req, res, _next) => {
  if (err && /^CORS:/.test(err.message)) {
    return res.status(403).json({ ok: false, message: 'Origen no permitido' });
  }
  console.error('[Error global]', err.message);
  res.status(500).json({ ok: false, message: 'Error interno del servidor' });
});

app.listen(PORT, () => {
  console.log(`[N0Loss API] Servidor escuchando en http://localhost:${PORT}`);
  console.log(`[N0Loss API] Entorno: ${process.env.NODE_ENV || 'development'}`);
  console.log(`[N0Loss API] Orígenes CORS permitidos: ${allowedOrigins.length ? allowedOrigins.join(', ') : '(todos — sin restricción, revisa CORS_ORIGINS)'}`);
});

module.exports = app;
