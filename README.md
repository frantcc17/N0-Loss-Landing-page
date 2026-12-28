# N0-Loss-Landing-page

Monorepo con pnpm: la landing de N0Loss y la demo del reto de 30 días que se construye según [SPEC.md](SPEC.md). Las normas de trabajo están en [CLAUDE.md](CLAUDE.md).

## Estructura

| Carpeta | Qué contiene |
| --- | --- |
| `frontend/`, `content/`, `scripts/` | Landing estática (ver abajo) |
| `api/index.js` | Función serverless de Vercel; reenvía `/api/*` a `apps/api` |
| `apps/api/` | API Express de la landing (JavaScript heredado en la raíz de la carpeta) y, en `src/demo/`, los endpoints de la demo en TypeScript. `pnpm build` los empaqueta en `apps/api/dist/demo.cjs` y la landing los monta en `/api` |
| `apps/keeper/` | Cierre nocturno de las cohortes y script de simulación de 30 días (`pnpm --filter @n0loss/keeper simulate`) |
| `apps/web/` | Web de la demo (Vite + TypeScript), publicada en `/reto` (`/demo` redirige allí). El panel interno de métricas está en `/reto/admin` (solo para `ADMIN_EMAILS`), con exportación CSV de los eventos |
| `packages/league-engine/` | Motor de liga puro y determinista (fase 1) |
| `packages/merkle/` | Árbol de Merkle de los premios, con la misma codificación de hojas que LeaguePool (fase 5) |
| `packages/stellar-client/` | Cliente de testnet: cuentas custodiadas, llamadas a DemoVault y LeaguePool, y el despliegue (`deploy:testnet`) |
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

`pnpm build` (lo que ejecuta Vercel) empaqueta la API de la demo y compila la web en `frontend/reto`. Variables de la demo: ver «Desplegar la demo». El cierre nocturno corre como cron de Vercel a las 22:05 y 23:05 UTC, que cubren las 00:00 de Madrid en invierno y en verano.

La CI (`.github/workflows/ci.yml`) ejecuta lint, tipos y tests en cada PR, y comprueba que la landing se regenera sin cambios y que la API carga.

## Desplegar la demo

La demo vive en el mismo proyecto de Vercel que la landing: `pnpm build` empaqueta la API (`apps/api/dist/demo.cjs`) y compila la web en `frontend/reto`. Las migraciones de `db/migrations/` se aplican solas en la primera petición a la demo.

1. **Contratos en testnet** (una vez). Compila los wasm en la CI (job `contracts`, artefacto `contracts-wasm`) y despliega con Node; las claves quedan en `~/.n0loss/testnet.env`, fuera del repositorio:
   ```
   gh run download <id-de-la-ejecución> -n contracts-wasm -D contracts/target/wasm32v1-none/release
   pnpm --filter @n0loss/stellar-client deploy:testnet
   ```
   Las direcciones públicas quedan en `contracts/.env.testnet` y en [contracts/README.md](contracts/README.md).
2. **Variables de entorno en Vercel** (todas en `.env.example`):
   - Demo: `DEMO_ENABLED`, `ADMIN_EMAILS`, `TEAM_EMAILS`, `DEMO_EVENT_SALT` y `CRON_SECRET`.
   - Testnet: `TESTNET_ENABLED=true`, `DEMO_KEY_ENCRYPTION_KEY` (`openssl rand -base64 32`; no se cambia una vez abierta la demo), `ADMIN_SECRET`, `KEEPER_SECRET` e `ISSUER_SECRET` (de `~/.n0loss/testnet.env`), y `TREASURY_ADDRESS`, `NEUR_CONTRACT_ID`, `LEAGUE_POOL_ID` y `DEMO_VAULT_WASM_HASH` (de `contracts/.env.testnet`).
   - Vídeos del reto: `AD_MANAGER_REWARDED_UNIT` (unidad de anuncios bonificados de Google Ad Manager) y `AD_MANAGER_CMP_PUBLISHER_ID` (mensaje de consentimiento de Google). Sin ellas, los vídeos son simulados y no generan ingresos. Lo que pagan los anunciantes es un ingreso de N0Loss. El importe del Premio fundador, que N0Loss paga con sus fondos al menos una vez al año, se anuncia desde el panel (`/reto/admin`).
   - `CORS_ORIGINS` solo si otra web llama a la API: orígenes exactos, sin comodines.
3. **Cola de testnet en GitHub**: la variable de repositorio `N0LOSS_BASE_URL` (por ejemplo `https://n0loss.com`) y el secreto `N0LOSS_CRON_SECRET` (el mismo `CRON_SECRET`). El workflow `chain-queue.yml` vacía la cola cada 10 minutos como red de seguridad.
4. **Comprobar**: `pnpm --filter @n0loss/keeper testnet-cycle` recorre un ciclo completo contra los contratos con una base de datos local (empezar, nómina, ahorro, cierre, cobro y retirada) e imprime los enlaces del explorador. `pnpm --filter @n0loss/keeper simulate` simula 30 días de una cohorte sin red.

El keeper da 5 XLM a cada cuenta nueva para comisiones; con los 10.000 de friendbot alcanza para unas 2.000 cuentas. El panel interno (`/reto/admin`) muestra los cierres y las transacciones de testnet pendientes o fallidas.

## Verificar un reparto

Cada noche, el cierre publica en LeaguePool la raíz de Merkle de los premios reales del día (época = número de la liga × 100 + día).

- **En la web:** `/reto/verificar?cohorte=N&dia=D` descarga los datos públicos del cierre, recalcula la raíz en tu navegador y la compara con la publicada. Enlaza la transacción de publicación y la de cada cobro en el explorador, y muestra la clasificación anonimizada del cierre (en params v3, el reparto del trimestre con escalón y turno de cada participante), con los participantes simulados marcados.
- **Los datos:** `GET /api/verify/N/D` devuelve los parámetros, el hash de la semilla (la semilla, cuando la liga ha terminado), la bolsa, las hojas (índice, cuenta de testnet e importe) y la clasificación anonimizada (en v3, además, el trimestre y las estrellas de cada participante).
- **Por tu cuenta:** cada hoja es el SHA-256 del XDR de `Leaf { index, account, amount }`, con el importe en unidades de 7 decimales (1 céntimo = 100.000), y los pares se combinan ordenados. `packages/merkle` lo implementa (`buildTree`), igual que el contrato. Con la semilla y los parámetros de `config/` se repiten todos los cierres con el motor (`packages/league-engine`).
- **En la cadena:** `epoch_info(época)` de LeaguePool devuelve la raíz, el total, lo financiado y lo cobrado.

## Web (frontend)

Sitio estático en `frontend/`, desplegado en Vercel con URLs limpias (`/faq`, `/guias/...`).

- **Portada:** `frontend/index.html`. También es la plantilla del resto de páginas: el menú, la lista de espera, los avisos, el pie y los modales se editan solo aquí.
- **Acceso:** `frontend/cuenta.html` gestiona el registro e inicio de sesión y, al entrar, devuelve a la página de origen (por defecto, la demo en `/reto`). La demo antigua de `/demo` se ha retirado: esa dirección redirige a `/reto`.
- **Cuentas:** los emails ya confirmados en la lista pueden registrarse sin referido; los demás necesitan un código válido. Todas las cuentas activan el acceso tras confirmar el email. Las tablas de cuentas y sesiones se crean desde `apps/api/schema.sql`.
- **Páginas y guías:** el contenido está en `content/pages/` y `content/guias/`; los títulos, descripciones y fechas, en `scripts/build-pages.js`.
- **Páginas sencillas:** «Cómo funciona», «Ligas» y «Patrocinadores» enseñan pasos cortos con iconos propios (`frontend/iconos.svg`) y calculadoras; las reglas completas van en desplegables y en `/bases`. Las calculadoras leen los parámetros de atributos `data-*` que escribe `build-pages.js`.
- **Después de cambiar la portada o el contenido**, regenera las páginas y el sitemap y sube los archivos generados:

  ```
  pnpm build:pages
  ```

- **Ver la web en local:** `npx serve frontend` (respeta las URLs limpias, como Vercel).
