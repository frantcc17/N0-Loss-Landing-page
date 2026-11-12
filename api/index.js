// api/index.js — Función serverless de Vercel. Todas las rutas /api/*
// se reescriben aquí (vercel.json) y las atiende la app Express.
module.exports = require('../apps/api/app');
