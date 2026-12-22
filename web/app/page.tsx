import LiveVault from '@/components/LiveVault';
import GuardrailConsole from '@/components/GuardrailConsole';
import ReceiptsLedger from '@/components/ReceiptsLedger';
import {
  ACCOUNTS,
  CONTRACT_ID,
  ERROR_TABLE,
  EXPLORER,
  REJECTED_ATTEMPTS,
  TXS,
  WASM_HASH,
  XLM_SAC,
} from '@/lib/evidence';

const GITHUB = 'https://github.com/wls723-spec/orbitguard';

function Mark() {
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
      <ellipse cx="12" cy="12" rx="10" ry="4.4" stroke="currentColor" strokeWidth="1.5" transform="rotate(-24 12 12)" />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <a className="brand" href="#top">
            <Mark />
            OrbitGuard
          </a>
          <nav className="topnav" aria-label="Sections">
            <a href="#vault">The vault</a>
            <a href="#console">Try it</a>
            <a href="#receipts">Receipts</a>
            <a href="#rules">Rules</a>
            <a href="#agents">For agents</a>
            <a href="#evidence">Evidence</a>
          </nav>
          <div className="topbar-meta">
            <span className="pill pill-live">
              <span className="pill-dot" />
              Stellar Testnet
            </span>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ── hero ─────────────────────────────────────────────── */}
        <section className="hero">
          <div className="wrap">
            <p className="eyebrow">Stellar Hacks: Full Orbit · Soroban · Stellar Testnet</p>
            <h1>
              Give your AI agent a wallet. <em>Not your whole balance.</em>
            </h1>
            <p className="hero-lede">
              OrbitGuard is a spending-policy vault on Stellar. The owner funds it and sets the rules — a per-payment
              cap, a daily budget, an allowlist of payees, an expiry, an emergency pause. The agent pays through a CLI
              or an MCP tool, and the Soroban contract itself refuses anything outside the policy.
            </p>
            <div className="hero-actions">
              <a className="btn" href="#console">
                Try the guardrail
              </a>
              <a className="btn btn-ghost" href={`${EXPLORER}/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer">
                Contract on Stellar Expert ↗
              </a>
              <a className="btn btn-ghost" href={GITHUB} target="_blank" rel="noreferrer">
                Source on GitHub ↗
              </a>
            </div>

            <div className="hero-strip">
              <div className="hero-stat">
                <div className="k">
                  <a href={`${EXPLORER}/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer">
                    {CONTRACT_ID.slice(0, 4)}…{CONTRACT_ID.slice(-4)}
                  </a>
                </div>
                <div className="l">OrbitVault contract deployed on Stellar testnet — the only source of truth on this page.</div>
              </div>
              <div className="hero-stat">
                <div className="k">5</div>
                <div className="l">policy-checked payments written on-chain as receipts (26.5 XLM in, 73.5 XLM left).</div>
              </div>
              <div className="hero-stat">
                <div className="k">13</div>
                <div className="l">testnet transactions: deploy, deposit, allowlist, spends, pause, policy update.</div>
              </div>
              <div className="hero-stat">
                <div className="k">0</div>
                <div className="l">secrets in the repository. Private keys stay on the owner&apos;s and agent&apos;s machines.</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 01 live vault ────────────────────────────────────── */}
        <section className="section" id="vault">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">01 — THE LIVE VAULT</div>
                <h2>Read straight from testnet</h2>
                <p className="section-sub">
                  Nothing below is cached in this site. The browser asks <code>/api/vault</code>, which simulates{' '}
                  <code>policy()</code>, <code>state()</code> and <code>balance()</code> against the deployed contract
                  at the moment of the request.
                </p>
              </div>
            </div>
            <LiveVault />
          </div>
        </section>

        {/* ── 02 console ───────────────────────────────────────── */}
        <section className="section" id="console">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">02 — TRY THE GUARDRAIL</div>
                <h2>Ask the contract: would this payment pass?</h2>
                <p className="section-sub">
                  <code>preview()</code> runs the exact same check as <code>spend()</code> without moving a token.
                  Change the recipient or the amount and see the contract&apos;s own answer.
                </p>
              </div>
            </div>
            <GuardrailConsole />
            <p className="note" style={{ marginTop: 18, maxWidth: '74ch' }}>
              When <code>spend()</code> is called for real, the same checks run inside the transaction. An agent that
              ignores the CLI and signs its own call still hits the same wall: the only key it holds can invoke{' '}
              <code>spend()</code> on this contract, and the contract checks the owner&apos;s policy before it calls{' '}
              <code>token.transfer</code>.
            </p>
          </div>
        </section>

        {/* ── 03 receipts ──────────────────────────────────────── */}
        <section className="section" id="receipts">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">03 — RECEIPTS</div>
                <h2>Every payment leaves a receipt in contract storage</h2>
                <p className="section-sub">
                  <code>spend()</code> stores a <code>Receipt</code> — id, recipient, amount, memo, timestamp and the
                  running spend for that UTC day — and emits a <code>Spend</code> event. Rows come from{' '}
                  <code>receipts(1, 25)</code>; the transaction column links each receipt to the transaction that
                  wrote it.
                </p>
              </div>
            </div>
            <ReceiptsLedger />
            <p className="note" style={{ marginTop: 14 }}>
              Receipt #5 was produced by the OrbitGuard CLI&apos;s own <code>spend</code> command while verifying this
              deployment (1.5 XLM → Vendor B, memo <code>cli-smoke-test</code>).
            </p>
          </div>
        </section>

        {/* ── 04 rules ─────────────────────────────────────────── */}
        <section className="section" id="rules">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">04 — WHAT THE CONTRACT ENFORCES</div>
                <h2>Six rules, checked in the same transaction that moves the tokens</h2>
              </div>
            </div>
            <div className="two-col">
              <div>
                <div className="rules" style={{ gridTemplateColumns: '1fr' }}>
                  <div className="rule">
                    <div className="code">01</div>
                    <div className="name">Recipient allowlist</div>
                    <div className="meaning">Only owner-approved addresses can be paid. Anything else is error #7.</div>
                  </div>
                  <div className="rule">
                    <div className="code">02</div>
                    <div className="name">Per-transaction cap</div>
                    <div className="meaning">
                      No single payment may exceed <code>per_tx_limit</code>. Over it: error #8.
                    </div>
                  </div>
                  <div className="rule">
                    <div className="code">03</div>
                    <div className="name">Daily budget</div>
                    <div className="meaning">
                      Spends in the current UTC day (ledger timestamp ÷ 86,400) cannot exceed{' '}
                      <code>daily_limit</code>. The counter rolls over on its own at 00:00 UTC. Over it: error #9.
                    </div>
                  </div>
                  <div className="rule">
                    <div className="code">04</div>
                    <div className="name">Emergency pause</div>
                    <div className="meaning">
                      The owner can stop all spending instantly with <code>set_paused(true)</code> — without moving
                      funds. While paused: error #5.
                    </div>
                  </div>
                  <div className="rule">
                    <div className="code">05</div>
                    <div className="name">Expiry</div>
                    <div className="meaning">
                      An optional Unix timestamp on the policy. After it passes, no spend is accepted: error #6.
                    </div>
                  </div>
                  <div className="rule">
                    <div className="code">06</div>
                    <div className="name">Solvency</div>
                    <div className="meaning">
                      The vault never pays out more than it holds: error #10. A zero or negative amount is #2.
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <div className="small-head">Contract error codes (u32)</div>
                <div className="table-wrap">
                  <table className="ledger" style={{ minWidth: 0 }}>
                    <thead>
                      <tr>
                        <th className="num">#</th>
                        <th>Name</th>
                        <th>Meaning</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ERROR_TABLE.map((e) => (
                        <tr key={e.code}>
                          <td className="num mono">{e.code}</td>
                          <td className="mono">{e.name}</td>
                          <td>{e.meaning}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="note" style={{ marginTop: 16 }}>
                  <strong>Why in a contract?</strong> An off-chain guard sits next to the agent it is supposed to
                  govern, so the same prompt injection that hijacks the agent can skip the guard. Here the agent key
                  can call exactly one function — <code>spend()</code>. It cannot raise a limit, add a payee, unpause,
                  or withdraw. Those functions check <code>owner.require_auth()</code>, and the owner key never leaves
                  the owner.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 05 for agents ────────────────────────────────────── */}
        <section className="section" id="agents">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">05 — FOR AGENTS</div>
                <h2>One command for the agent, one config for the MCP client</h2>
                <p className="section-sub">
                  The repository ships a plain-ESM CLI, a small SDK and an MCP server (stdio). The agent only ever
                  needs its own key.
                </p>
              </div>
            </div>
            <div className="code-split">
              <div className="code-card">
                <div className="code-title">
                  <span>MCP client config (Claude Desktop · Cursor · Cline)</span>
                </div>
                <pre>{`{
  "mcpServers": {
    "orbitguard": {
      "command": "node",
      "args": ["/abs/path/orbitguard/cli/src/mcp-server.mjs"],
      "env": {
        "ORBIT_CONTRACT_ID": "${CONTRACT_ID}",
        "ORBIT_SOURCE": "${ACCOUNTS.owner}",
        "ORBIT_AGENT_SECRET": "S…  agent key only"
      }
    }
  }
}`}</pre>
              </div>
              <div className="code-card">
                <div className="code-title">
                  <span>CLI (cli/src/cli.mjs)</span>
                </div>
                <pre>{`$ export ORBIT_CONTRACT_ID=${CONTRACT_ID}
$ export ORBIT_SOURCE=${ACCOUNTS.owner}
$ export ORBIT_AGENT_SECRET=S…   # agent key

$ orbitguard policy
  vault balance  73.5 XLM
  per-tx limit   50 XLM
  daily limit    200 XLM
  spent today    26.5 XLM  (remaining 173.5 XLM)

$ orbitguard spend ${ACCOUNTS.vendorA.slice(0, 6)}…${ACCOUNTS.vendorA.slice(-4)} 2 --memo "api-credits-1043"
PAID  receipt #6  2 XLM → vendor A
  tx  https://stellar.expert/explorer/testnet/tx/…

$ orbitguard spend ${ACCOUNTS.vendorA.slice(0, 6)}…${ACCOUNTS.vendorA.slice(-4)} 60 --memo "over-per-tx"
REJECT  error #8 ExceedsPerTxLimit — above the per-transaction limit.`}</pre>
              </div>
            </div>
            <div className="tool-list">
              <div className="tool-item">
                <code>orbit_policy</code>
                <span>Read the policy, today&apos;s spend, remaining budget and vault balance.</span>
              </div>
              <div className="tool-item">
                <code>orbit_preview</code>
                <span>Ask the contract whether recipient + amount would pass (view call, no fee).</span>
              </div>
              <div className="tool-item">
                <code>orbit_spend</code>
                <span>Preview, then execute a policy-checked payment and return the receipt + tx link.</span>
              </div>
              <div className="tool-item">
                <code>orbit_receipts</code>
                <span>List receipts from contract storage.</span>
              </div>
            </div>
            <p className="note" style={{ marginTop: 16 }}>
              Owner commands: <code>fund</code>, <code>allow</code>, <code>disallow</code>, <code>pause</code>,{' '}
              <code>resume</code>, <code>set-policy</code>, <code>set-agent</code>, <code>withdraw</code>. Tests:{' '}
              <code>cd cli &amp;&amp; npm test</code>. The contract is verified end-to-end on testnet by{' '}
              <code>scripts/e2e-testnet.sh</code>.
            </p>
          </div>
        </section>

        {/* ── 06 architecture ──────────────────────────────────── */}
        <section className="section" id="how">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">06 — HOW IT WORKS</div>
                <h2>Owner sets rules · contract holds funds · agent spends inside them</h2>
              </div>
            </div>
            <div className="flow">
              <div className="flow-box">
                <h4>Owner (key stays offline)</h4>
                <ul className="flow-list">
                  <li>
                    <span className="n">01</span>
                    <span>
                      <code>deposit</code> — fund the vault with XLM (Stellar Asset Contract).
                    </span>
                  </li>
                  <li>
                    <span className="n">02</span>
                    <span>
                      <code>set_policy</code> — per-tx cap, daily cap, expiry.
                    </span>
                  </li>
                  <li>
                    <span className="n">03</span>
                    <span>
                      <code>set_allowed</code> — allowlist payees.
                    </span>
                  </li>
                  <li>
                    <span className="n">04</span>
                    <span>
                      <code>set_paused</code> / <code>withdraw</code> — stop or reclaim funds.
                    </span>
                  </li>
                </ul>
              </div>
              <div className="flow-box">
                <h4>OrbitVault · Soroban contract</h4>
                <ul className="flow-list">
                  <li>
                    <span className="n">1</span>
                    <span>
                      <code>preview(recipient, amount)</code> — read-only verdict.
                    </span>
                  </li>
                  <li>
                    <span className="n">2</span>
                    <span>
                      <code>spend(recipient, amount, memo)</code> — <code>agent.require_auth()</code> → check six
                      rules → <code>token.transfer</code> → write receipt → emit <code>Spend</code>.
                    </span>
                  </li>
                  <li>
                    <span className="n">3</span>
                    <span>All owner functions call <code>owner.require_auth()</code>.</span>
                  </li>
                  <li>
                    <span className="n">4</span>
                    <span>State: instance (policy, state) + persistent (allowlist, receipts), TTL extended on use.</span>
                  </li>
                </ul>
              </div>
              <div className="flow-box">
                <h4>Agent (its own key only)</h4>
                <ul className="flow-list">
                  <li>
                    <span className="n">a</span>
                    <span>LLM / automation calls the MCP tool or the CLI.</span>
                  </li>
                  <li>
                    <span className="n">b</span>
                    <span>
                      <code>preview</code> first — a rejected payment is never signed.
                    </span>
                  </li>
                  <li>
                    <span className="n">c</span>
                    <span>
                      <code>spend</code> is signed by the agent key and submitted to Soroban RPC.
                    </span>
                  </li>
                  <li>
                    <span className="n">d</span>
                    <span>Gets back receipt id + transaction hash.</span>
                  </li>
                </ul>
              </div>
            </div>
            <p className="note" style={{ marginTop: 18 }}>
              Contract: <code>contracts/orbit-vault/src/lib.rs</code> (Soroban SDK 30.1, 457 lines){' '}
              · WASM hash <code className="mono">{WASM_HASH.slice(0, 12)}…</code> · token:{' '}
              <code className="mono">XLM SAC {XLM_SAC.slice(0, 6)}…{XLM_SAC.slice(-4)}</code>.
            </p>
          </div>
        </section>

        {/* ── 07 evidence ──────────────────────────────────────── */}
        <section className="section" id="evidence">
          <div className="wrap">
            <div className="section-head">
              <div>
                <div className="section-num">07 — TESTNET EVIDENCE</div>
                <h2>Everything on this page can be checked on-chain</h2>
                <p className="section-sub">
                  Contract <code>{CONTRACT_ID}</code> · network Stellar testnet. Each link opens the transaction in
                  Stellar Expert.
                </p>
              </div>
            </div>

            <div className="table-wrap" style={{ marginBottom: 22 }}>
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Kind</th>
                    <th>Action</th>
                    <th>Detail</th>
                    <th>Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {TXS.map((t) => (
                    <tr key={t.hash}>
                      <td>
                        <span className={`kind kind-${t.kind}`}>{t.kind}</span>
                      </td>
                      <td>
                        <strong>{t.label}</strong>
                      </td>
                      <td>{t.detail}</td>
                      <td>
                        <a className="tx-link mono" href={`${EXPLORER}/tx/${t.hash}`} target="_blank" rel="noreferrer">
                          {t.hash.slice(0, 12)}… ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="small-head">Rejected during simulation — no transaction was ever signed</div>
            <div className="table-wrap">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Attempt</th>
                    <th>Contract error</th>
                    <th>Name</th>
                    <th>Why</th>
                  </tr>
                </thead>
                <tbody>
                  {REJECTED_ATTEMPTS.map((r) => (
                    <tr key={r.attempted + r.code}>
                      <td>
                        <strong>{r.attempted}</strong>
                      </td>
                      <td>
                        <span className="kind kind-reject">#{r.code}</span>
                      </td>
                      <td className="mono">{r.name}</td>
                      <td>{r.context}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="note" style={{ marginTop: 16 }}>
              Reproduce from an empty machine: <code>scripts/deploy-testnet.sh</code> funds fresh testnet keys with
              Friendbot, deploys the WASM and configures the policy; <code>scripts/e2e-testnet.sh</code> runs the same
              sequence of approved and rejected spends and prints every transaction hash.
            </p>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap foot-inner">
          <span>OrbitGuard — MIT licensed · built for Stellar Hacks: Full Orbit (DoraHacks), December 2026</span>
          <span>
            <a href={GITHUB} target="_blank" rel="noreferrer">
              github.com/wls723-spec/orbitguard
            </a>{' '}
            ·{' '}
            <a href={`${EXPLORER}/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer">
              contract on Stellar Expert
            </a>
          </span>
        </div>
      </footer>
    </>
  );
}
