# OrbitGuard

**Give your AI agent a wallet. Not your whole balance.**

A Soroban spending-policy vault for AI agents on Stellar. The owner funds the vault and sets the rules — per-payment cap, daily budget, recipient allowlist, expiry and an emergency pause. The agent pays through a CLI, a small SDK or an MCP tool, and **the contract itself refuses anything outside the policy**.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, December 2026) — theme: “Anything on Stellar”, ai agents / payments / Soroban.

- **Live demo:** https://orbitguard-app.vercel.app
- **DoraHacks BUIDL:** https://dorahacks.io/build/55956
- **Contract (testnet):** `CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F` — [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F)
- **WASM hash:** `4398877485adda43822cd59cba7f395e57675c56805b6a2ae6ce750c4dfa6f59` (= `sha256` of a fresh reproducible build — see [Verifying the bytecode](#verifying-the-bytecode))
- **License:** MIT

---

## The problem

In 2026 agents got wallets: x402 and MPP payments went live on Stellar mainnet, and the Stellar CLI ships commands made for AI agents. But handing an autonomous agent a funded wallet means trusting it with the whole balance across every future prompt. One prompt injection, one bad tool call, one hallucinated invoice — and the money is gone.

The usual fix is an off-chain “guardrail” call that sits next to the agent. That is a suggestion, not a boundary: the same input that hijacks the agent can skip the guard.

## What OrbitGuard does

1. **Owner funds a vault and sets a policy** — per-transaction limit, daily limit, optional expiry, an allowlist of recipients, and a pause switch. Only the owner key can change any of that (`owner.require_auth()`).
2. **The agent holds its own key that can call exactly one function: `spend(recipient, amount, memo)`.** Every call is checked *inside the contract, in the same invocation that moves the tokens*:
   - recipient is on the allowlist (`#7 RecipientNotAllowed`)
   - `amount ≤ per_tx_limit` (`#8 ExceedsPerTxLimit`)
   - `spent_today + amount ≤ daily_limit` (`#9 ExceedsDailyLimit`) — the UTC-day counter rolls over automatically
   - vault is not paused (`#5 Paused`) and the policy has not expired (`#6 Expired`)
   - vault holds enough XLM (`#10 InsufficientVaultBalance`); `amount > 0` (`#2`)
3. **Every successful payment leaves a receipt in contract storage** (`id, recipient, amount, memo, timestamp, spent_today_after, total_spent_after`) and emits a `Spend` event.
4. **`preview(recipient, amount)`** runs the exact same check as a free view call, so an agent (or the dashboard) can ask “would this pass?” before signing anything.
5. **Owners can pause instantly and sweep funds back** with `set_paused(bool)` and `withdraw(amount, close)`.

**Who it is for:** teams shipping agents that pay for APIs/data/compute on Stellar (x402/MPP-style flows), exchanges or treasury bots that delegate small operational budgets, and anyone who wants to give an agent a budget without giving it the treasury.

## Architecture

```
            Owner (key stays offline)                    Agent / LLM (its own key)
            ─────────────────────────                    ────────────────────────
   deposit(amount)  set_policy(per_tx, daily, expires)    MCP server  (stdio)  ·  CLI
   set_allowed(addr, bool)  set_agent(addr)               orbitguard policy | preview | spend | receipts
   set_paused(bool)  withdraw(amount, close)                           │
            │  owner.require_auth()                                    │  agent.require_auth()
            ▼                                                          ▼
   ┌──────────────────────── OrbitVault (Soroban contract) ────────────────────────────┐
   │  preview(recipient, amount)   → view: run the policy check, touch nothing         │
   │  spend(recipient, amount, memo)                                                   │
   │      1. agent.require_auth()                                                      │
   │      2. check: paused · expiry · allowlist · per-tx · daily · balance             │
   │      3. token.transfer(vault → recipient)        (XLM Stellar Asset Contract)     │
   │      4. state.spent_today += amount; receipts[id] = Receipt{…}; emit Spend        │
   │  owner functions: deposit · set_policy · set_agent · set_allowed · set_paused ·   │
   │                   withdraw              each guarded by owner.require_auth()      │
   └──────────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
                          Allowlisted recipient (vendor)
```

The contract is tiny (20 KB WASM) and stateless apart from:
`instance` storage: `Policy`, `SpendState`; `persistent` storage: allowlist entries and receipts (TTL extended on use).

## Repository layout

```
contracts/orbit-vault/        Soroban contract (Rust, soroban-sdk 30.1) — src/lib.rs (457 lines)
cli/                          OrbitGuard CLI, SDK (ESM) and MCP server
  src/vault.mjs                 SDK: read state via simulation, invoke spend/deposit/…
  src/cli.mjs                   CLI: policy, receipts, preview, spend, fund, allow, pause, …
  src/mcp-server.mjs            MCP server (stdio): orbit_policy, orbit_preview, orbit_spend, orbit_receipts
  test/vault.test.mjs           node:test — XLM↔stroops, error parsing, local policy mirror
web/                          Next.js 16 dashboard (this site): live vault, guardrail console, receipts, evidence
scripts/
  deploy-testnet.sh             build → Friendbot keys → deploy → deposit → allowlist
  e2e-testnet.sh                full approved/rejected walk-through on fresh testnet keys via the CLI
  evidence.json                 every testnet transaction hash from this deployment
```

## How to run

### A. Try the live demo

Open the deployed site, look at the live vault (read from testnet), and use **“Ask the contract”** to test `preview()` with different recipients and amounts.

### B. Run the dashboard locally

```bash
cd web
npm install
npm run dev          # http://localhost:3210
```

The dashboard reads the deployed testnet vault by default (no keys, no env needed). Optional env (see `.env.example`): `NEXT_PUBLIC_ORBIT_CONTRACT_ID`, `ORBIT_RPC_URL`, `ORBIT_READ_SOURCE`.
`npm run build && npm start` for a production build.

### C. Use the CLI or the MCP server

```bash
cd cli
npm install

export ORBIT_CONTRACT_ID=CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F
export ORBIT_SOURCE=GCDX2QP6OJNJJAOFGM36IDRPLCMLUJ3TB25WCBRG7YZJLMET5ZMJ6WWU   # any existing account, for view simulations

node src/cli.mjs policy           # limits, today's spend, remaining budget, balance
node src/cli.mjs receipts         # receipts from contract storage
node src/cli.mjs preview GAJFUEQFR5NPQZXQLJD6IS5LF66IAPNPFDTBMOIY5HCB2M7Q7BTIVSAP 2
node src/cli.mjs preview GAJFUEQFR5NPQZXQLJD6IS5LF66IAPNPFDTBMOIY5HCB2M7Q7BTIVSAP 60   # → REJECT #8
```

To **spend**, export the agent secret as `ORBIT_AGENT_SECRET` and run:

```bash
node src/cli.mjs spend <recipient G…> 2 --memo "api-credits-1043"
```

(`spend` previews first; a payment the policy would reject is never signed. The demo agent key is not published — run the script below to create your own vault and agent in ~1 minute.)

**MCP** (Claude Desktop, Cursor, Cline, …) — add to the MCP client config and restart it:

```json
{
  "mcpServers": {
    "orbitguard": {
      "command": "node",
      "args": ["/absolute/path/to/orbitguard/cli/src/mcp-server.mjs"],
      "env": {
        "ORBIT_CONTRACT_ID": "CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F",
        "ORBIT_SOURCE": "GCDX2QP6OJNJJAOFGM36IDRPLCMLUJ3TB25WCBRG7YZJLMET5ZMJ6WWU",
        "ORBIT_AGENT_SECRET": "S…"
      }
    }
  }
}
```

Tools: `orbit_policy`, `orbit_preview`, `orbit_spend`, `orbit_receipts`.

### D. Full walk-through from scratch on testnet (free)

Requirements: [Stellar CLI](https://github.com/stellar/stellar-cli/releases) v30+, Rust with the `wasm32v1-none` target (`rustup target add wasm32v1-none`), Node ≥ 20.

```bash
npm --prefix cli install

# 1) Fresh keys (Friendbot), build, deploy, deposit 100 XLM, allowlist a vendor
./scripts/deploy-testnet.sh

# 2) Approved and rejected payments through the OrbitGuard CLI (fresh vault,
#    ~10 testnet transactions, prints every hash)
./scripts/e2e-testnet.sh
```

No card, no mainnet, no real funds: everything uses Friendbot-funded testnet XLM.

### E. Tests and checks

```bash
npm --prefix cli test             # node:test — 5 tests (amounts, error codes, policy mirror)
npm --prefix web run typecheck    # tsc --noEmit
npm --prefix web run build        # production build
```

## Environment variables

| Variable | Used by | Meaning |
|---|---|---|
| `ORBIT_CONTRACT_ID` | CLI, MCP | OrbitVault contract id (`C…`) |
| `ORBIT_RPC_URL` | CLI, MCP, web | Soroban RPC URL (default `https://soroban-testnet.stellar.org`) |
| `ORBIT_NETWORK_PASSPHRASE` | CLI, MCP, web | Default testnet passphrase |
| `ORBIT_SOURCE` | CLI, MCP, web | An existing account used only as the source of read-only simulations |
| `ORBIT_AGENT_SECRET` | CLI, MCP | Agent key (`S…`) — can only call `spend()` |
| `ORBIT_OWNER_SECRET` | CLI | Owner key (`S…`) — fund, allow, policy, pause, withdraw |

`.env.example` lists them; no secret is stored in this repository.

## Contract API (`contracts/orbit-vault/src/lib.rs`)

| Function | Auth | What it does |
|---|---|---|
| `__constructor(owner, agent, token, per_tx_limit, daily_limit, expires_at)` | deployer | Configures the vault. `(10⁷ stroops = 1 XLM)` |
| `deposit(from, amount) → balance` | `from` | Pull `amount` of the XLM SAC from `from` into the vault |
| `spend(recipient, amount, memo) → Receipt` | `agent` | Policy check → `token.transfer` → receipt + `Spend` event |
| `preview(recipient, amount) → Result<(), Error>` | none (view) | Same check as `spend`, no state change, no fee |
| `set_policy(per_tx_limit, daily_limit, expires_at) → Policy` | `owner` | Change limits / expiry |
| `set_agent(new_agent) → Policy` | `owner` | Rotate the agent key |
| `set_allowed(recipient, allowed) → bool` | `owner` | Add/remove a recipient from the allowlist |
| `set_paused(paused) → bool` | `owner` | Emergency stop / resume |
| `withdraw(amount, close) → remaining` | `owner` | Sweep funds back to the owner; `close=true` deletes state when empty |
| `policy() → Policy`, `state() → SpendState`, `balance() → i128`, `allowed(addr) → bool`, `remaining_today() → i128`, `receipt(id) → Receipt`, `receipts(start, count) → Vec<Receipt>` | none (views) | Read state |

Events (`#[contractevent]`): `Init`, `Deposit`, `PolicyChanged`, `AgentChanged`, `AllowedSet`, `PausedSet`, `Withdraw`, `Closed`, `Spend`.

Error codes: `1 NotInitialized · 2 AmountNotPositive · 3 InvalidLimits · 4 InvalidExpiry · 5 Paused · 6 Expired · 7 RecipientNotAllowed · 8 ExceedsPerTxLimit · 9 ExceedsDailyLimit · 10 InsufficientVaultBalance · 11 ReceiptNotFound · 12 VaultNotEmpty`.

---

## On-chain evidence (Stellar testnet)

Every row below is a real transaction on the testnet vault `CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F` (see `scripts/evidence.json` for the machine-readable copy).

| Action | Detail | Transaction |
|---|---|---|
| Upload WASM | `orbit_vault.wasm` (20 KB) | [a4031c6e…](https://stellar.expert/explorer/testnet/tx/a4031c6ef3c8bb4c6cd78be3fb3ee2e436c24d0051501e3b7047b4dcaced277c) |
| Deploy vault | constructor: owner, agent, XLM SAC, 10 XLM/tx, 25 XLM/day | [aa0e7bdd…](https://stellar.expert/explorer/testnet/tx/aa0e7bddf08b6017801598150e21d5226774b51782171dde493c34667873baeb) |
| Deposit 100 XLM | owner → vault | [a30c5eb4…](https://stellar.expert/explorer/testnet/tx/a30c5eb47721d1ced97a890ed9aea3ce9214376fa24eb10b9152aa95ea77cfcb) |
| Allow vendor A | `set_allowed(vendor A, true)` | [492e4c7a…](https://stellar.expert/explorer/testnet/tx/492e4c7a1fe2ed414ffe35979bc85b727e46f1ebc597bc1931006bc45af61236) |
| Allow vendor B | `set_allowed(vendor B, true)` | [ce72ebcb…](https://stellar.expert/explorer/testnet/tx/ce72ebcb11e8ee228ce3f7822b05b33a712d64b1292859a02d6916d5e18685a9) |
| Spend #1 · 5 XLM | vendor A · `api-credits-1042` | [d6cc24ee…](https://stellar.expert/explorer/testnet/tx/d6cc24ee653b42bc79b69bf211cef80580a75ed7cafa9cae08ac9116f9fd150a) |
| Spend #2 · 4 XLM | vendor B · `price-oracle-batch-7` | [47bdc969…](https://stellar.expert/explorer/testnet/tx/47bdc9696b18fac32efa1ea3b52a096616d9b8d530267f7e60a9f50e57fc9e3b) |
| Spend #3 · 10 XLM | vendor A · `batch-inference-88` | [b5f97059…](https://stellar.expert/explorer/testnet/tx/b5f97059fe14be4a4bb9c6ad67c477ba49af94d79a7c26080a3dc52c7a3b6655) |
| Spend #4 · 6 XLM | vendor B · `oracle-feed-topup` — hits the 25 XLM daily cap | [bb3d6353…](https://stellar.expert/explorer/testnet/tx/bb3d635358f6076b09f1c73db9194bf5d0f9881347e6d65683d3c3cdb6a86b6a) |
| Pause / Resume | `set_paused(true)` → `set_paused(false)` | [25288892…](https://stellar.expert/explorer/testnet/tx/25288892ee2113e528f2b8b3f730da542967790de9b471bd4b956a5b9b64857b) / [18a86458…](https://stellar.expert/explorer/testnet/tx/18a86458b2f2ee401d00068309ce654989a768ab86382e8bc9a738db22e35d81) |
| Update policy | per-tx 50 XLM, daily 200 XLM | [543cdb10…](https://stellar.expert/explorer/testnet/tx/543cdb10b7f7b6af45ecaf81578875a23e9f16b6ec5f79659489fc30830eb3bd) |
| Spend #5 · 1.5 XLM | executed by the OrbitGuard CLI (`orbitguard spend`) | [b9463d3c…](https://stellar.expert/explorer/testnet/tx/b9463d3ceda076478a4da39181c907fac4a8bc3b2e078ae4077ddd97c65c96d4) |

**Rejected by the contract during simulation — no transaction was signed:**

| Attempt | Error | Why |
|---|---|---|
| 11 XLM → vendor A | `#8 ExceedsPerTxLimit` | policy at the time: 10 XLM per tx |
| 1 XLM → unknown address | `#7 RecipientNotAllowed` | never allowlisted |
| 10 XLM → vendor A | `#9 ExceedsDailyLimit` | 19 XLM already spent that UTC day (25 XLM cap) |
| 1 XLM → vendor A | `#9 ExceedsDailyLimit` | daily cap already at 25 XLM |
| 1 XLM while paused | `#5 Paused` | owner had called `set_paused(true)` |

A second, completely independent vault was created by `scripts/e2e-testnet.sh` (contract `CDV6PJ5NH3QDH534IDRUMVMALQD6ESY3KGJAFZS2EM7BSUU4ZSSBRCMO`): deploy, deposit, allowlist, four approved spends and the same five rejection paths, all through the CLI — output ends with `E2E OK`.

### Verifying the bytecode

```bash
cd contracts/orbit-vault
STELLAR_CLI_VERSION=30.1.0 cargo build --target wasm32v1-none --release
sha256sum target/wasm32v1-none/release/orbit_vault.wasm
# 4398877485adda43822cd59cba7f395e57675c56805b6a2ae6ce750c4dfa6f59
```

That is the exact `wasm hash` the testnet deploy transaction installed.

## Security model & honest limitations

**What is enforced on-chain**
- Only the owner can change limits, allowlist, agent, pause state, or withdraw; every one of those calls starts with `owner.require_auth()`.
- The agent key can only call `spend()` (and nothing else) — a fully compromised agent can still spend only within the owner's caps, to allowlisted addresses, until pause/expiry, and cannot touch the vault balance.
- The daily counter uses the ledger timestamp (UTC day = `timestamp / 86 400`), so rollover needs no keeper.
- `spend` checks `token.balance(vault) ≥ amount` before transferring; `withdraw` only pays the owner.

**Limitations / not done (upfront)**
- **Testnet only.** No mainnet deployment, not audited.
- **One agent, one token.** The vault holds XLM (native SAC); there is no multi-agent role or per-recipient cap. Rotating the agent is a single owner call.
- **The agent key is the agent's identity.** It sits in the agent's environment (`ORBIT_AGENT_SECRET`); OrbitGuard limits what that key can do, it does not protect the key from being stolen.
- **No Rust unit tests in the repo.** The `soroban-sdk` testutils host build needs more RAM than the 4 GB build machine had; contract behaviour is instead verified end-to-end on the real network by `scripts/e2e-testnet.sh` (and the 13 transactions above). The CLI's pure logic (amount conversion, error parsing, local policy mirror) is covered by `npm --prefix cli test`.
- **Receipts are not paginated by id range search** — `receipts(start, count)` reads a contiguous range; fine for a few hundred receipts, not an indexer.
- **No frontend wallet connection** — the dashboard is read + `preview` only by design; writes happen through the CLI/MCP so no keys are exposed to a browser.

## License

MIT — see [LICENSE](./LICENSE).
