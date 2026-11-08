# N0-Loss-Landing-page

## Web (frontend)

Sitio estático en `frontend/`, desplegado en Vercel con URLs limpias (`/faq`, `/guias/...`).

- **Portada:** `frontend/index.html`. También es la plantilla del resto de páginas: el menú, la lista de espera, los avisos, el pie y los modales se editan solo aquí.
- **Acceso y demo privada:** `frontend/cuenta.html` gestiona el registro e inicio de sesión; `frontend/demo.html` y `frontend/demo.js` contienen el onboarding y la simulación local. La demo exige una sesión verificada, no ejecuta operaciones financieras y conserva sus supuestos solo en el navegador.
- **Cuentas:** los emails ya confirmados en la lista pueden registrarse sin referido; los demás necesitan un código válido. Todas las cuentas activan el acceso tras confirmar el email. Las tablas de cuentas y sesiones se crean desde `backend/schema.sql`.
- **Páginas y guías:** el contenido está en `content/pages/` y `content/guias/`; los títulos, descripciones y fechas, en `scripts/build-pages.js`.
- **Después de cambiar la portada o el contenido**, regenera las páginas y el sitemap y sube los archivos generados:

  ```
  npm run build:pages
  ```

- **Ver la web en local:** `npx serve frontend` (respeta las URLs limpias, como Vercel).
