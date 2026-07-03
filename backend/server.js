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

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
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
  const ip = req.ip || req.headers['x-forwarded-for'] || null;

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

// --- MANEJO DE RUTAS NO ENCONTRADAS (404) COMPATIBLE CON EXPRESS 5 ---
app.use('/*splat', (_req, res) => {
  res.status(404).json({ ok: false, message: 'Ruta no encontrada' });
});

// --- CONTROLADOR GLOBAL DE ERRORES ---
app.use((err, _req, res, _next) => {
  console.error('[Error global]', err.message);
  res.status(500).json({ ok: false, message: 'Error interno del servidor' });
});

app.listen(PORT, () => {
  console.log(`[N0Loss API] Servidor escuchando en http://localhost:${PORT}`);
  console.log(`[N0Loss API] Entorno: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
