#!/usr/bin/env bash
# Deploys the demo contracts to Stellar testnet (SPEC.md, "Despliegue en testnet").
#
#   1. Creates and funds with friendbot the admin, keeper, issuer and treasury accounts.
#   2. Issues nEUR (7 decimals) and deploys its Stellar Asset Contract; keeper and treasury trust it.
#   3. Builds the contracts, deploys LeaguePool and uploads the DemoVault wasm, whose hash the
#      keeper uses to deploy one vault per cohort.
#
# Keys live in the Stellar CLI keystore (outside the repository), never in this repository.
# The script writes only public addresses and hashes to contracts/.env.testnet (git-ignored).
# Re-running it reuses existing accounts and the nEUR contract, and deploys a new LeaguePool.
#
# Requires: stellar CLI (23 or later), Rust with the wasm32v1-none target. Testnet only.
set -euo pipefail

NETWORK=testnet
ASSET_CODE=nEUR
PREFIX=${N0LOSS_KEY_PREFIX:-n0loss}
cd "$(dirname "$0")"

log() { printf '\n== %s\n' "$*"; }

account() {
  local name="$PREFIX-$1"
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    stellar keys generate "$name" --network "$NETWORK" --fund >/dev/null
  else
    stellar keys fund "$name" --network "$NETWORK" >/dev/null 2>&1 || true
  fi
  stellar keys address "$name"
}

log "Accounts (funded with friendbot)"
ADMIN=$(account admin)
KEEPER=$(account keeper)
ISSUER=$(account issuer)
TREASURY=$(account treasury)
printf 'admin %s\nkeeper %s\nissuer %s\ntreasury %s\n' "$ADMIN" "$KEEPER" "$ISSUER" "$TREASURY"

log "nEUR asset contract"
ASSET="$ASSET_CODE:$ISSUER"
NEUR=$(stellar contract asset deploy --asset "$ASSET" --source-account "$PREFIX-issuer" --network "$NETWORK" 2>/dev/null ||
  stellar contract id asset --asset "$ASSET" --network "$NETWORK")
echo "nEUR $NEUR"

log "Trustlines to nEUR (keeper funds the pool, treasury receives its share)"
for who in keeper treasury; do
  stellar tx new change-trust --source-account "$PREFIX-$who" --line "$ASSET" --network "$NETWORK" >/dev/null 2>&1 ||
    echo "  $who: trustline already present"
done

log "Build"
stellar contract build
WASM_DIR=target/wasm32v1-none/release

log "LeaguePool"
LEAGUE_POOL=$(stellar contract deploy --wasm "$WASM_DIR/league_pool.wasm" --source-account "$PREFIX-admin" --network "$NETWORK" \
  -- --admin "$ADMIN" --asset "$NEUR")
echo "LeaguePool $LEAGUE_POOL"

log "DemoVault wasm"
DEMO_VAULT_WASM_HASH=$(stellar contract upload --wasm "$WASM_DIR/demo_vault.wasm" --source-account "$PREFIX-admin" --network "$NETWORK")
echo "DemoVault wasm hash $DEMO_VAULT_WASM_HASH"

cat >.env.testnet <<ENV
# Written by contracts/deploy.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Public data only.
STELLAR_NETWORK=$NETWORK
NEUR_ASSET=$ASSET
NEUR_CONTRACT_ID=$NEUR
LEAGUE_POOL_ID=$LEAGUE_POOL
DEMO_VAULT_WASM_HASH=$DEMO_VAULT_WASM_HASH
ADMIN_ADDRESS=$ADMIN
KEEPER_ADDRESS=$KEEPER
ISSUER_ADDRESS=$ISSUER
TREASURY_ADDRESS=$TREASURY
ENV

log "Done: contracts/.env.testnet"
cat .env.testnet
echo
echo "Secret keys stay in the Stellar CLI keystore. Copy them to the keeper's environment only"
echo "(for example: stellar keys show $PREFIX-admin), never into the repository."
