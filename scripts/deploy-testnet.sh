#!/usr/bin/env bash
# Deploy OrbitVault to Stellar testnet from scratch.
#
# Requirements: stellar CLI (v30+), Rust with the wasm32v1-none target.
# Creates three local testnet identities (owner, agent, vendor), funds them with
# Friendbot, uploads the WASM, deploys the vault with a starting policy and
# allowlists the vendor. Prints the new contract id and transaction hashes.
#
# Usage: scripts/deploy-testnet.sh [per_tx_xlm] [daily_xlm]
set -euo pipefail

PER_TX_XLM="${1:-10}"
DAILY_XLM="${2:-25}"
NETWORK="testnet"
TOKEN="CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC" # native XLM Stellar Asset Contract

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
wasm="$here/contracts/orbit-vault/target/wasm32v1-none/release/orbit_vault.wasm"

command -v stellar >/dev/null || { echo "stellar CLI not found: https://github.com/stellar/stellar-cli/releases"; exit 1; }

echo "→ building contract (wasm32v1-none, release)"
(cd "$here/contracts/orbit-vault" && STELLAR_CLI_VERSION="$(stellar --version | head -1 | awk '{print $2}')" cargo build --target wasm32v1-none --release)
sha256sum "$wasm"

for name in orbit-owner orbit-agent orbit-vendor; do
  if ! stellar keys address "$name" >/dev/null 2>&1; then
    echo "→ creating + funding identity $name"
    stellar keys generate --fund --network "$NETWORK" "$name" >/dev/null
  fi
done

OWNER="$(stellar keys address orbit-owner)"
AGENT="$(stellar keys address orbit-agent)"
VENDOR="$(stellar keys address orbit-vendor)"
STROOPS=10000000 # 1 XLM = 10^7 stroops

echo "→ owner  $OWNER"
echo "→ agent  $AGENT"
echo "→ vendor $VENDOR"

echo "→ deploying OrbitVault"
stellar contract deploy \
  --wasm "$wasm" \
  --source-account orbit-owner \
  --network "$NETWORK" \
  -- \
  --owner "$OWNER" \
  --agent "$AGENT" \
  --token "$TOKEN" \
  --per_tx_limit "$((PER_TX_XLM * STROOPS))" \
  --daily_limit "$((DAILY_XLM * STROOPS))" \
  --expires_at 0 | tee /tmp/orbitguard-deploy.out

VAULT="$(tail -1 /tmp/orbitguard-deploy.out)"
echo "→ contract id: $VAULT"

echo "→ funding the vault with 100 XLM from the owner and allowlisting the vendor"
stellar contract invoke --contract-id "$VAULT" --source-account orbit-owner --network "$NETWORK" -- \
  deposit --from "$OWNER" --amount "$((100 * STROOPS))" >/dev/null
stellar contract invoke --contract-id "$VAULT" --source-account orbit-owner --network "$NETWORK" -- \
  set_allowed --recipient "$VENDOR" --allowed true >/dev/null

echo "VAULT=$VAULT OWNER=$OWNER AGENT=$AGENT VENDOR=$VENDOR"
