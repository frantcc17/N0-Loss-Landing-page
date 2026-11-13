# Contratos Soroban

Lee entera la sección "Contratos Soroban" de SPEC.md antes de tocar esta carpeta.

Workspace de Rust con los dos contratos de la demo ([SPEC.md](../SPEC.md), "Contratos Soroban"), con soroban-sdk 28 y OpenZeppelin Stellar 0.8 (`stellar-access` para el administrador y `stellar-contract-utils` para el verificador de Merkle).

| Contrato | Qué hace |
| --- | --- |
| `demo_vault` | Una bóveda por cohorte. Participaciones con redondeo a favor de la bóveda, tope de 1.000 nEUR por cuenta y 750.000 nEUR en total, y reparto del rendimiento solo por encima de la marca de agua (30 % a LeaguePool, 10 % a la tesorería y el resto sube el valor de cuota). El suelo del ahorrador (60 %) es una constante. `simulate_loss` solo existe con la feature `demo`, activa por defecto. OpenZeppelin 0.8 no trae módulo de bóveda, así que la contabilidad está escrita a mano con la interfaz de la SPEC. |
| `league_pool` | Uno para toda la demo. Cada época (cohorte × 100 + día) tiene su raíz de Merkle; los ganadores cobran con su prueba una sola vez y lo reclamado nunca supera el total publicado. |

La hoja de premio es el SHA-256 del XDR de `Leaf { index, account, amount }`, con pares ordenados al combinar. [`packages/merkle`](../packages/merkle) construye el árbol en TypeScript con la misma codificación y escribe `league_pool/src/test_fixture.rs`, que el test `a_tree_built_in_typescript_verifies_in_rust` verifica en Rust. Si cambia la codificación: `UPDATE_RUST_FIXTURE=1 pnpm --filter @n0loss/merkle test`.

## Tests y compilación

```
cargo test
cargo build --release --target wasm32v1-none
```

La CI (job `contracts`) ejecuta ambos en cada PR y guarda los wasm como artefacto.

## Despliegue en testnet

Con Node (recomendado en Windows, donde Stellar CLI y los binarios compilados pueden estar bloqueados):

```
gh run download <id-de-la-ejecución> -n contracts-wasm -D contracts/target/wasm32v1-none/release
pnpm --filter @n0loss/stellar-client deploy:testnet
```

Los wasm salen del artefacto `contracts-wasm` de la CI. El script crea y fondea con friendbot las cuentas de admin, keeper, emisor y tesorería; emite nEUR y despliega su contrato de activo; da confianza a nEUR desde keeper y tesorería; despliega LeaguePool y sube el wasm de DemoVault para que el keeper despliegue uno por cohorte (con el depósito semilla de 1 nEUR).

Las claves se leen de `ADMIN_SECRET`, `KEEPER_SECRET`, `ISSUER_SECRET` y `TREASURY_SECRET` si existen; si no, se crean y se guardan en `~/.n0loss/testnet.env` (o en `N0LOSS_SECRETS_FILE`), siempre fuera del repositorio. Dentro del repositorio solo se escriben direcciones públicas: `contracts/.env.testnet` (ignorado por git) y la tabla de abajo.

Con Stellar CLI hace lo mismo `./deploy.sh`; las claves quedan en el almacén de la CLI.

### Direcciones en testnet

<!-- testnet-addresses:start -->
Pendiente del primer despliegue.
<!-- testnet-addresses:end -->
