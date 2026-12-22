# AGENTS.md — OrbitGuard

Quick instructions for anyone (human or agent) who clones this repository.

## What this is

OrbitGuard is a **Soroban spending-policy vault for AI agents on Stellar testnet**.
The owner funds the vault and sets limits; the agent spends inside them through a CLI or an MCP
server; the contract enforces the policy on-chain.

- Live demo: https://orbitguard-app.vercel.app
- Contract (testnet): `CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F`
- Explorer: https://stellar.expert/explorer/testnet/contract/CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F
- WASM hash: `4398877485adda43822cd59cba7f395e57675c56805b6a2ae6ce750c4dfa6f59`

## One command to start the demo

```bash
cd web && npm install && npm run dev      # http://localhost:3210  (reads the deployed testnet vault, no keys needed)
```

For the agent side (reads and `preview` need no key):

```bash
cd cli && npm install
export ORBIT_CONTRACT_ID=CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F
export ORBIT_SOURCE=GCDX2QP6OJNJJAOFGM36IDRPLCMLUJ3TB25WCBRG7YZJLMET5ZMJ6WWU
node src/cli.mjs policy
node src/cli.mjs preview GAJFUEQFR5NPQZXQLJD6IS5LF66IAPNPFDTBMOIY5HCB2M7Q7BTIVSAP 2
node src/cli.mjs preview GAJFUEQFR5NPQZXQLJD6IS5LF66IAPNPFDTBMOIY5HCB2M7Q7BTIVSAP 60   # REJECT #8
```

## Full testnet run from scratch (free, ~1 minute)

Needs `stellar` CLI v30+ and Rust with `wasm32v1-none`:

```bash
npm --prefix cli install
./scripts/deploy-testnet.sh     # Friendbot keys → build → deploy → deposit 100 XLM → allowlist vendor
./scripts/e2e-testnet.sh        # approved + rejected spends via the CLI, prints every tx hash
```

## Where things are

| Path | What |
|---|---|
| `contracts/orbit-vault/src/lib.rs` | The Soroban contract (policy check, token transfer, receipts, events) |
| `cli/src/vault.mjs` | SDK: read views by simulation, submit writes with a keypair |
| `cli/src/cli.mjs` | CLI: `policy · receipts · preview · spend · fund · allow · pause · set-policy · withdraw · mcp` |
| `cli/src/mcp-server.mjs` | MCP server (stdio): `orbit_policy · orbit_preview · orbit_spend · orbit_receipts` |
| `cli/test/vault.test.mjs` | `node --test` unit tests for pure logic |
| `web/` | Next.js dashboard: live vault (`/api/vault`), guardrail console (`/api/preview`) |
| `scripts/evidence.json` | Every testnet transaction hash from this deployment |
| `README.md` | Full docs: contract API, error codes, evidence table, limitations |

## Rules of the road

- Never commit secrets. Keys come from env vars (`ORBIT_AGENT_SECRET`, `ORBIT_OWNER_SECRET`) or the
  `stellar` CLI's local identity store; `.env.example` holds names only.
- Testnet only (Friendbot XLM). No mainnet, no paid resources.
- `spend` always calls `preview` first and refuses to sign a payment the contract would reject.
- Contract error codes: `2 AmountNotPositive · 5 Paused · 6 Expired · 7 RecipientNotAllowed ·
  8 ExceedsPerTxLimit · 9 ExceedsDailyLimit · 10 InsufficientVaultBalance`.
