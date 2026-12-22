#!/usr/bin/env node
/**
 * OrbitGuard CLI — policy-guarded spending for AI agents on Stellar.
 *
 * Configuration comes from the environment (see .env.example):
 *   ORBIT_CONTRACT_ID        OrbitVault contract id (C...)
 *   ORBIT_RPC_URL            Soroban RPC URL (default: testnet)
 *   ORBIT_SOURCE             An existing account used as the read-only simulation source
 *   ORBIT_AGENT_SECRET       agent secret key (for `spend`)
 *   ORBIT_OWNER_SECRET       owner secret key (for `fund`, `allow`, `pause`, ...)
 */
import { Keypair } from '@stellar/stellar-sdk';
import { OrbitVault, TESTNET, toStroops, fromStroops } from './vault.mjs';

const args = process.argv.slice(2);

function flagValue(name, fallback = undefined) {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  return args[i + 1];
}
function hasFlag(name) {
  return args.includes(`--${name}`);
}

function env(name, fallback = undefined) {
  return process.env[name] ?? fallback;
}

function makeVault() {
  const contractId = env('ORBIT_CONTRACT_ID');
  if (!contractId) fail('ORBIT_CONTRACT_ID is not set. Export it or copy .env.example to .env.');
  const ownerSecret = env('ORBIT_OWNER_SECRET');
  const agentSecret = env('ORBIT_AGENT_SECRET');
  let source = env('ORBIT_SOURCE');
  if (!source && ownerSecret) source = Keypair.fromSecret(ownerSecret).publicKey();
  if (!source && agentSecret) source = Keypair.fromSecret(agentSecret).publicKey();
  if (!source) fail('Set ORBIT_SOURCE to an existing Stellar account (G...) so read calls can be simulated.');
  return new OrbitVault({
    contractId,
    rpcUrl: env('ORBIT_RPC_URL', TESTNET.rpcUrl),
    networkPassphrase: env('ORBIT_NETWORK_PASSPHRASE', TESTNET.networkPassphrase),
    sourceAddress: source,
  });
}

function fail(msg, code = 1) {
  console.error(`orbitguard: ${msg}`);
  process.exit(code);
}

function printJson(obj) {
  console.log(
    JSON.stringify(obj, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2),
  );
}

function fmtDate(unix) {
  return new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

async function cmdPolicy() {
  const vault = makeVault();
  const snap = await vault.snapshot();
  const out = {
    contract: vault.contractId,
    owner: snap.policy.owner,
    agent: snap.policy.agent,
    token: snap.policy.token,
    paused: snap.policy.paused,
    expires_at: snap.policy.expires_at,
    per_tx_limit_xlm: fromStroops(snap.policy.per_tx_limit),
    daily_limit_xlm: fromStroops(snap.policy.daily_limit),
    spent_today_xlm: fromStroops(snap.state.spent_today),
    remaining_today_xlm: fromStroops(snap.remainingToday),
    total_spent_xlm: fromStroops(snap.state.total_spent),
    vault_balance_xlm: fromStroops(snap.balance),
    receipts: snap.state.receipt_count,
    utc_day: Number(snap.state.day),
  };
  if (hasFlag('json')) return printJson(out);
  console.log(`OrbitVault  ${vault.contractId}`);
  console.log(`  owner          ${out.owner}`);
  console.log(`  agent          ${out.agent}`);
  console.log(`  status         ${out.paused ? 'PAUSED' : 'active'}${out.expires_at ? ` · expires ${fmtDate(out.expires_at)}` : ' · no expiry'}`);
  console.log(`  vault balance  ${out.vault_balance_xlm} XLM`);
  console.log(`  per-tx limit   ${out.per_tx_limit_xlm} XLM`);
  console.log(`  daily limit    ${out.daily_limit_xlm} XLM`);
  console.log(`  spent today    ${out.spent_today_xlm} XLM  (remaining ${out.remaining_today_xlm} XLM)`);
  console.log(`  total spent    ${out.total_spent_xlm} XLM across ${out.receipts} receipts`);
}

async function cmdReceipts() {
  const vault = makeVault();
  const count = Number(flagValue('count', '20'));
  const start = Number(flagValue('start', '1'));
  const list = await vault.receipts(start, count);
  if (hasFlag('json')) return printJson(list);
  if (!list.length) return console.log('No receipts yet.');
  for (const r of list) {
    console.log(
      `#${r.id}  ${fmtDate(r.timestamp)}  ${fromStroops(r.amount).padStart(8)} XLM  ${r.recipient}  "${r.memo}"  (spent today ${fromStroops(r.spent_today_after)} XLM)`,
    );
  }
}

async function cmdPreview() {
  const [recipient, amountXlm] = args.slice(1).filter((a) => !a.startsWith('--'));
  if (!recipient || !amountXlm) fail('usage: orbitguard preview <recipient> <xlm>');
  const vault = makeVault();
  const res = await vault.preview(recipient, toStroops(amountXlm));
  if (hasFlag('json')) return printJson(res);
  if (res.decision === 'ACCEPT') {
    console.log(`ACCEPT  the contract would allow ${amountXlm} XLM → ${recipient}`);
  } else {
    console.log(`REJECT  error #${res.code} ${res.name} — ${res.reason}`);
    process.exitCode = 2;
  }
}

async function cmdSpend() {
  const [recipient, amountXlm] = args.slice(1).filter((a) => !a.startsWith('--') && !isFlagValue(a));
  if (!recipient || !amountXlm) fail('usage: orbitguard spend <recipient> <xlm> --memo <text>');
  const secret = env('ORBIT_AGENT_SECRET');
  if (!secret) fail('ORBIT_AGENT_SECRET is not set.');
  const memo = flagValue('memo', '');
  const vault = makeVault();

  // Ask the contract first: never sign a transaction the policy would reject.
  const pre = await vault.preview(recipient, toStroops(amountXlm));
  if (pre.decision !== 'ACCEPT') {
    if (hasFlag('json')) return printJson({ decision: 'REJECT', ...pre });
    console.error(`REJECT  error #${pre.code} ${pre.name} — ${pre.reason}`);
    process.exit(2);
  }
  const res = await vault.spend(secret, { recipient, amount: toStroops(amountXlm), memo });
  if (hasFlag('json')) return printJson({ decision: 'ACCEPT', ...res });
  console.log(`PAID  receipt #${res.receipt.id}  ${amountXlm} XLM → ${recipient}`);
  console.log(`  memo       ${memo}`);
  console.log(`  tx         ${res.explorer}`);
  console.log(`  spent today ${fromStroops(res.receipt.spent_today_after)} XLM`);
}

function isFlagValue(a) {
  const flags = ['--memo', '--json', '--count', '--start', '--per-tx', '--daily', '--expires'];
  return flags.includes(a);
}

async function cmdOwner(method) {
  const secret = env('ORBIT_OWNER_SECRET');
  if (!secret) fail('ORBIT_OWNER_SECRET is not set.');
  const vault = makeVault();
  const positional = args.slice(1).filter((a) => !a.startsWith('--') && !isFlagValue(a));
  let res;
  switch (method) {
    case 'fund': {
      const [amountXlm] = positional;
      if (!amountXlm) fail('usage: orbitguard fund <xlm>');
      const owner = (await vault.policy()).owner;
      res = await vault.deposit(secret, owner, toStroops(amountXlm));
      break;
    }
    case 'allow':
    case 'disallow': {
      const [recipient] = positional;
      if (!recipient) fail('usage: orbitguard allow <recipient> | disallow <recipient>');
      res = await vault.setAllowed(secret, recipient, method === 'allow');
      break;
    }
    case 'pause':
    case 'resume':
      res = await vault.setPaused(secret, method === 'pause');
      break;
    case 'set-policy': {
      const perTx = flagValue('per-tx');
      const daily = flagValue('daily');
      if (!perTx || !daily) fail('usage: orbitguard set-policy --per-tx <xlm> --daily <xlm> [--expires <unix>]');
      res = await vault.setPolicy(secret, {
        perTxLimit: toStroops(perTx),
        dailyLimit: toStroops(daily),
        expiresAt: Number(flagValue('expires', '0')),
      });
      break;
    }
    case 'set-agent': {
      const [agent] = positional;
      if (!agent) fail('usage: orbitguard set-agent <address>');
      res = await vault.setAgent(secret, agent);
      break;
    }
    case 'withdraw': {
      const [amountXlm] = positional;
      if (!amountXlm) fail('usage: orbitguard withdraw <xlm> [--close]');
      res = await vault.withdraw(secret, toStroops(amountXlm), hasFlag('close'));
      break;
    }
    default:
      fail(`unknown command: ${method}`);
  }
  if (hasFlag('json')) return printJson(res);
  console.log(`ok  tx ${res.explorer}`);
}

async function cmdMcp() {
  const { startMcpServer } = await import('./mcp-server.mjs');
  await startMcpServer();
}

function usage() {
  console.log(`orbitguard — policy-guarded XLM spending for AI agents on Stellar

Usage: orbitguard <command> [args]

Read (no key needed):
  policy                              show policy, limits and today's usage
  receipts [--start N] [--count N]    list on-chain receipts
  preview <recipient> <xlm>           ask the contract whether a spend would pass

Agent:
  spend <recipient> <xlm> --memo TXT  preview + execute a policy-checked payment
  mcp                                 run the MCP server on stdio (for Claude, Cursor, ...)

Owner (needs ORBIT_OWNER_SECRET):
  fund <xlm>                          deposit XLM into the vault
  allow <recipient> | disallow <recipient>
  pause | resume
  set-policy --per-tx <xlm> --daily <xlm> [--expires <unix>]
  set-agent <address>
  withdraw <xlm> [--close]

Global: --json prints machine-readable output.`);
}

async function main() {
  const cmd = args[0];
  switch (cmd) {
    case 'policy':
      return cmdPolicy();
    case 'receipts':
      return cmdReceipts();
    case 'preview':
      return cmdPreview();
    case 'spend':
      return cmdSpend();
    case 'fund':
    case 'allow':
    case 'disallow':
    case 'pause':
    case 'resume':
    case 'set-policy':
    case 'set-agent':
    case 'withdraw':
      return cmdOwner(cmd);
    case 'mcp':
      return cmdMcp();
    case undefined:
    case '-h':
    case '--help':
      return usage();
    default:
      console.error(`Unknown command: ${cmd}`);
      usage();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`orbitguard: ${err.message}`);
  process.exit(1);
});
