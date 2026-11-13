# N0-Loss-Landing-page

Monorepo con pnpm: la landing de N0Loss y la demo del reto de 30 días que se construye según [SPEC.md](SPEC.md). Las normas de trabajo están en [CLAUDE.md](CLAUDE.md).

## Estructura

| Carpeta | Qué contiene |
| --- | --- |
| `frontend/`, `content/`, `scripts/` | Landing estática (ver abajo) |
| `api/index.js` | Función serverless de Vercel; reenvía `/api/*` a `apps/api` |
| `apps/api/` | API Express de la landing (JavaScript heredado en la raíz de la carpeta) y, en `src/demo/`, los endpoints de la demo en TypeScript. `pnpm build` los empaqueta en `apps/api/dist/demo.cjs` y la landing los monta en `/api` |
| `apps/keeper/` | Cierre nocturno de las cohortes y script de simulación de 30 días (`pnpm --filter @n0loss/keeper simulate`) |
| `apps/web/` | Web de la demo (Vite + TypeScript), publicada en `/reto` mientras `/demo` mantiene la página actual. El panel interno de métricas está en `/reto/admin` (solo para `ADMIN_EMAILS`), con exportación CSV de los eventos |
| `packages/league-engine/` | Motor de liga puro y determinista (fase 1) |
| `packages/merkle/` | Árbol de Merkle de los premios, con la misma codificación de hojas que LeaguePool (fase 5) |
| `packages/stellar-client/` | Cliente de testnet (fase 6) |
| `config/params.v1.json` | Parámetros versionados de la liga; un test comprueba que coinciden con SPEC.md |
| `contracts/` | Contratos Soroban DemoVault y LeaguePool, con sus tests y `deploy.sh` (ver [contracts/README.md](contracts/README.md)) |
| `db/migrations/`, `reference/` | Migraciones SQL y simulación de referencia |
| `emblems/` | Generador y SVG de los emblemas |

## Comandos

Requiere Node 20 o superior y pnpm 9 (`corepack enable` lo instala con la versión fijada en `package.json`).

```
pnpm install
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm build` (lo que ejecuta Vercel) empaqueta la API de la demo y compila la web en `frontend/reto`. Variables de la demo: `DEMO_ENABLED`, `ADMIN_EMAILS`, `DEMO_EVENT_SALT` y `CRON_SECRET` (ver `.env.example`). El cierre nocturno corre como cron de Vercel a las 22:05 y 23:05 UTC, que cubren las 00:00 de Madrid en invierno y en verano.

La CI (`.github/workflows/ci.yml`) ejecuta lint, tipos y tests en cada PR, y comprueba que la landing se regenera sin cambios y que la API carga.

## Web (frontend)

Sitio estático en `frontend/`, desplegado en Vercel con URLs limpias (`/faq`, `/guias/...`).

- **Portada:** `frontend/index.html`. También es la plantilla del resto de páginas: el menú, la lista de espera, los avisos, el pie y los modales se editan solo aquí.
- **Acceso y demo privada:** `frontend/cuenta.html` gestiona el registro e inicio de sesión; `frontend/demo.html` y `frontend/demo.js` contienen el onboarding y la simulación local. La demo exige una sesión verificada, no ejecuta operaciones financieras y conserva sus supuestos solo en el navegador.
- **Cuentas:** los emails ya confirmados en la lista pueden registrarse sin referido; los demás necesitan un código válido. Todas las cuentas activan el acceso tras confirmar el email. Las tablas de cuentas y sesiones se crean desde `apps/api/schema.sql`.
- **Páginas y guías:** el contenido está en `content/pages/` y `content/guias/`; los títulos, descripciones y fechas, en `scripts/build-pages.js`.
- **Después de cambiar la portada o el contenido**, regenera las páginas y el sitemap y sube los archivos generados:

  ```
  pnpm build:pages
  ```

- **Ver la web en local:** `npx serve frontend` (respeta las URLs limpias, como Vercel).
