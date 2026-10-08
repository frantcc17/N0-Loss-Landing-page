// server.js — Arranque local del backend N0Loss (en Vercel no se usa)
'use strict';

const app  = require('./app');
const PORT = process.env.PORT || 3000;
const { allowedOrigins } = app.locals;

app.listen(PORT, () => {
  console.log(`[N0Loss API] Servidor escuchando en http://localhost:${PORT}`);
  console.log(`[N0Loss API] Entorno: ${process.env.NODE_ENV || 'development'}`);
  console.log(`[N0Loss API] Orígenes CORS permitidos: ${allowedOrigins.length ? allowedOrigins.join(', ') : '(todos — sin restricción, revisa CORS_ORIGINS)'}`);
});
