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
Desplegado el 2026-11-13.

| | Dirección |
| --- | --- |
| nEUR (contrato de activo, `nEUR`) | [`CALNH6WHR23KLVBM5BZE4ANWGYZ75TEPOAJ5X765K6V5B6QGHMA3FCOX`](https://stellar.expert/explorer/testnet/contract/CALNH6WHR23KLVBM5BZE4ANWGYZ75TEPOAJ5X765K6V5B6QGHMA3FCOX) |
| LeaguePool | [`CCX3QROAG3O5ASP3TFZO6RKSQF2BZWZJMROEVN4S3HUUV7ITNVBPTSVH`](https://stellar.expert/explorer/testnet/contract/CCX3QROAG3O5ASP3TFZO6RKSQF2BZWZJMROEVN4S3HUUV7ITNVBPTSVH) |
| Hash del wasm de DemoVault | `d89051bf7837ab5408e7cf624af4e972d110d165a0a170646a926ba5b30b821d` |
| Emisor de nEUR | [`GB4VRTOEGZ3UUAFCTUNHAFPUPORMRIZGMWCA477A6YERIPASLTC2K5R2`](https://stellar.expert/explorer/testnet/account/GB4VRTOEGZ3UUAFCTUNHAFPUPORMRIZGMWCA477A6YERIPASLTC2K5R2) |
| Tesorería | [`GBMXTMDHWESG7PR7FR76PN5MCPRF6GN7TI7YTGRDRR55MWY444DR3WQP`](https://stellar.expert/explorer/testnet/account/GBMXTMDHWESG7PR7FR76PN5MCPRF6GN7TI7YTGRDRR55MWY444DR3WQP) |
| Admin | [`GBIBLRN7W3T4FDLFMSQ3RYZD63WAQN4MF7T6BQTHWIU6GYG5YMX2IEVP`](https://stellar.expert/explorer/testnet/account/GBIBLRN7W3T4FDLFMSQ3RYZD63WAQN4MF7T6BQTHWIU6GYG5YMX2IEVP) |
| Keeper | [`GAJIZ64LLKLRFB7QTUICPEDYKHINNEX4KBF3M4NJN5KS2GMFDUODVK5P`](https://stellar.expert/explorer/testnet/account/GAJIZ64LLKLRFB7QTUICPEDYKHINNEX4KBF3M4NJN5KS2GMFDUODVK5P) |
<!-- testnet-addresses:end -->

DemoVault de la liga 1 (cohorte 1, diciembre de 2026): [`CBUW3LGQIZFOBDIXXA46PAD3UYON3LVXMTENCDODFLSZ3JU6LCLYXRNF`](https://stellar.expert/explorer/testnet/contract/CBUW3LGQIZFOBDIXXA46PAD3UYON3LVXMTENCDODFLSZ3JU6LCLYXRNF).

La web enlaza estas direcciones en `/verificalo` (`content/pages/verificalo.html`): si se vuelve a desplegar, hay que actualizar esa página; un test lo comprueba.

### Ciclo completo grabado en testnet (aceptación de la fase 6)

`pnpm --filter @n0loss/keeper testnet-cycle` recorre la demo contra estos contratos, con una base de datos local: empieza, cobra la nómina, ahorra, cierra el día 1, reclama el premio y retira. La primera ejecución (14 de noviembre de 2026) dio la misma raíz en Postgres y en LeaguePool (`b4bdd6d0…98d957c9`):

| Paso | Transacción |
| --- | --- |
| Despliegue del vault de la liga | [`8254f7d3…`](https://stellar.expert/explorer/testnet/tx/8254f7d32b6d4b1ab7633be63f5958b73d5e19754b8bb943a7932bf0a66d1007) |
| Cuenta custodiada creada | [`16c5492c…`](https://stellar.expert/explorer/testnet/tx/16c5492c50ddef7a00b02479cc20f874afbb48d62d32a7b878417cc20ba7e3f5) |
| Nómina (acuñación de nEUR) | [`e497db67…`](https://stellar.expert/explorer/testnet/tx/e497db67930abe9bef0a2a8aa2114c59c5deebe9924f695bb406e1c581f77e76) |
| Depósito en el vault | [`e9345423…`](https://stellar.expert/explorer/testnet/tx/e93454236362e55e7ca8088da75efe68be3af7b9ca8cc1f7d02e6343387396cc) |
| Cierre: `report_yield` de la liga | [`6bdbb1eb…`](https://stellar.expert/explorer/testnet/tx/6bdbb1eba7a4f0dab27660930f40655aec1a68a7bb9c4136ff1e36f571dfe0d1) |
| Cierre: `fund` de LeaguePool | [`8ee157ad…`](https://stellar.expert/explorer/testnet/tx/8ee157add90441f06939dd24e1d2f94b116fc88ab9e25ab88d1e303a4e1f96c1) |
| Cierre: `publish_root` | [`f43d1f37…`](https://stellar.expert/explorer/testnet/tx/f43d1f3740f61f494b2013f502f1760340151576da4e42b802cf95d26451683b) |
| Cobro del premio (`claim`) | [`536a1626…`](https://stellar.expert/explorer/testnet/tx/536a1626b41bf92bfd09694e809262aefbe0fa1bd32c494e093247c68fa83c06) |
| Retirada | [`6eed7729…`](https://stellar.expert/explorer/testnet/tx/6eed7729490fe81df231fbe7a5524d815c89c64dcab9b0f1e8c696e231a02d21) |
