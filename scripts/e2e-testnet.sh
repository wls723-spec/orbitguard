#!/usr/bin/env bash
# End-to-end walk through OrbitGuard on Stellar testnet, using only the
# product's own CLI (cli/src/cli.mjs) and free testnet XLM.
#
#   scripts/e2e-testnet.sh
#
# Needs: stellar CLI (to create/fund throwaway keys), Node >= 20, `npm --prefix cli install`.
# Uses fresh owner / agent / vendor / stranger identities, so it never touches
# the demo vault that the website reads.
#
# Expects to be run from the repository root.
set -euo pipefail

NETWORK="testnet"
TOKEN="CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
STROOPS=10000000
RUN="e2e-$(date +%s)"

for name in "o-$RUN" "a-$RUN" "v-$RUN" "s-$RUN"; do
  stellar keys generate --fund --network "$NETWORK" "$name" >/dev/null
done

OWNER="$(stellar keys address "o-$RUN")"
AGENT="$(stellar keys address "a-$RUN")"
VENDOR="$(stellar keys address "v-$RUN")"
STRANGER="$(stellar keys address "s-$RUN")"

export ORBIT_OWNER_SECRET="$(stellar keys secret "o-$RUN")"
export ORBIT_AGENT_SECRET="$(stellar keys secret "a-$RUN")"
export ORBIT_SOURCE="$OWNER"

echo "→ deploy (per-tx 10 XLM, daily 25 XLM)"
VAULT="$(stellar contract deploy \
  --wasm contracts/orbit-vault/target/wasm32v1-none/release/orbit_vault.wasm \
  --source-account "o-$RUN" --network "$NETWORK" -- \
  --owner "$OWNER" --agent "$AGENT" --token "$TOKEN" \
  --per_tx_limit "$((10 * STROOPS))" --daily_limit "$((25 * STROOPS))" --expires_at 0 \
  | tail -1)"
export ORBIT_CONTRACT_ID="$VAULT"
echo "  contract: $VAULT"

node cli/src/cli.mjs fund 100
node cli/src/cli.mjs allow "$VENDOR"

echo "→ approved spend 5 XLM"
node cli/src/cli.mjs spend "$VENDOR" 5 --memo "e2e-1"

echo "→ rejected: 11 XLM is over the 10 XLM per-tx limit"
if node cli/src/cli.mjs spend "$VENDOR" 11 --memo "e2e-over-tx"; then
  echo "ERROR: expected a rejection"; exit 1
fi

echo "→ rejected: stranger is not allowlisted"
if node cli/src/cli.mjs spend "$STRANGER" 1 --memo "e2e-stranger"; then
  echo "ERROR: expected a rejection"; exit 1
fi

echo "→ approved spend 10 XLM, then 6 XLM + 5 XLM reach the daily cap"
node cli/src/cli.mjs spend "$VENDOR" 10 --memo "e2e-2"
node cli/src/cli.mjs spend "$VENDOR" 6 --memo "e2e-3"
node cli/src/cli.mjs spend "$VENDOR" 4 --memo "e2e-4"

echo "→ rejected: daily cap is exhausted"
if node cli/src/cli.mjs spend "$VENDOR" 1 --memo "e2e-over-daily"; then
  echo "ERROR: expected a rejection"; exit 1
fi

echo "→ pause, expect rejection, resume"
node cli/src/cli.mjs pause
if node cli/src/cli.mjs spend "$VENDOR" 1 --memo "e2e-paused"; then
  echo "ERROR: expected a rejection"; exit 1
fi
node cli/src/cli.mjs resume

echo "→ final policy snapshot"
node cli/src/cli.mjs policy
node cli/src/cli.mjs receipts

echo "E2E OK — contract $VAULT"
