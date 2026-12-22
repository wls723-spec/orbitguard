#!/usr/bin/env node
/**
 * OrbitGuard MCP server (stdio) — exposes the OrbitVault to any MCP client
 * (Claude Desktop, Cursor, Cline, ...).
 *
 * Tools:
 *   orbit_policy    read the vault policy, today's usage and balance
 *   orbit_preview   ask the contract whether a recipient + amount would pass
 *   orbit_spend     execute a policy-checked XLM payment (needs ORBIT_AGENT_SECRET)
 *   orbit_receipts  list on-chain receipts
 *
 * Env: ORBIT_CONTRACT_ID, ORBIT_RPC_URL, ORBIT_SOURCE, ORBIT_AGENT_SECRET
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Keypair } from '@stellar/stellar-sdk';
import { OrbitVault, TESTNET, toStroops, fromStroops } from './vault.mjs';

const json = (value) => ({
  content: [
    {
      type: 'text',
      text: JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2),
    },
  ],
});

function getVault() {
  const contractId = process.env.ORBIT_CONTRACT_ID;
  if (!contractId) throw new Error('ORBIT_CONTRACT_ID is not configured for the OrbitGuard MCP server.');
  let source = process.env.ORBIT_SOURCE;
  const secret = process.env.ORBIT_AGENT_SECRET;
  if (!source && secret) source = Keypair.fromSecret(secret).publicKey();
  if (!source) throw new Error('ORBIT_SOURCE (an existing Stellar account) is not configured.');
  return new OrbitVault({
    contractId,
    rpcUrl: process.env.ORBIT_RPC_URL ?? TESTNET.rpcUrl,
    networkPassphrase: process.env.ORBIT_NETWORK_PASSPHRASE ?? TESTNET.networkPassphrase,
    sourceAddress: source,
  });
}

export function buildServer() {
  const server = new McpServer({ name: 'orbitguard', version: '0.1.0' });

  server.registerTool(
    'orbit_policy',
    {
      title: 'OrbitGuard vault policy',
      description:
        'Read the OrbitVault spending policy (owner, agent, per-transaction limit, daily limit, expiry, pause state) together with today\'s spend, remaining budget and vault balance. Values are in XLM unless noted.',
    },
    async () => {
      const vault = getVault();
      const snap = await vault.snapshot();
      return json({
        contract: vault.contractId,
        owner: snap.policy.owner,
        agent: snap.policy.agent,
        paused: snap.policy.paused,
        expires_at: snap.policy.expires_at,
        per_tx_limit_xlm: fromStroops(snap.policy.per_tx_limit),
        daily_limit_xlm: fromStroops(snap.policy.daily_limit),
        spent_today_xlm: fromStroops(snap.state.spent_today),
        remaining_today_xlm: fromStroops(snap.remainingToday),
        total_spent_xlm: fromStroops(snap.state.total_spent),
        vault_balance_xlm: fromStroops(snap.balance),
        receipts: snap.state.receipt_count,
      });
    },
  );

  server.registerTool(
    'orbit_preview',
    {
      title: 'Preview a spend against the on-chain policy',
      description:
        'Ask the OrbitVault contract (view simulation, no transaction, no fee) whether a payment of `amount_xlm` to `recipient` would be accepted right now. Returns ACCEPT, or REJECT with the contract error code and reason.',
      inputSchema: {
        recipient: z.string().describe('Stellar account (G...) to pay'),
        amount_xlm: z.string().describe('Amount in XLM, e.g. "2.5"'),
      },
    },
    async ({ recipient, amount_xlm }) => {
      const vault = getVault();
      const res = await vault.preview(recipient, toStroops(amount_xlm));
      return json({ recipient, amount_xlm, ...res, raw: undefined });
    },
  );

  server.registerTool(
    'orbit_spend',
    {
      title: 'Pay a vendor from the OrbitVault',
      description:
        'Spend XLM from the OrbitVault to an allowlisted recipient. The contract enforces the per-transaction cap, the daily cap, the allowlist, expiry and pause state — a payment that breaks policy is rejected on-chain. Needs ORBIT_AGENT_SECRET (the agent key). Returns the receipt and a Stellar Expert link.',
      inputSchema: {
        recipient: z.string().describe('Stellar account (G...) to pay — must be on the owner\'s allowlist'),
        amount_xlm: z.string().describe('Amount in XLM, e.g. "2.5"'),
        memo: z.string().describe('Short human-readable reference stored on-chain with the receipt'),
      },
    },
    async ({ recipient, amount_xlm, memo }) => {
      const vault = getVault();
      const secret = process.env.ORBIT_AGENT_SECRET;
      if (!secret) throw new Error('ORBIT_AGENT_SECRET is not configured; the MCP server can preview but not spend.');
      const amount = toStroops(amount_xlm);
      const pre = await vault.preview(recipient, amount);
      if (pre.decision !== 'ACCEPT') {
        return json({ decision: 'REJECT', code: pre.code, error: pre.name, reason: pre.reason });
      }
      const res = await vault.spend(secret, { recipient, amount, memo });
      return json({
        decision: 'ACCEPT',
        receipt_id: res.receipt.id,
        recipient,
        amount_xlm,
        memo,
        spent_today_after_xlm: fromStroops(res.receipt.spent_today_after),
        tx: res.hash,
        explorer: res.explorer,
      });
    },
  );

  server.registerTool(
    'orbit_receipts',
    {
      title: 'List OrbitVault receipts',
      description: 'List recent on-chain receipts (id, recipient, amount, memo, timestamp, running daily spend).',
      inputSchema: {
        count: z.number().int().min(1).max(50).optional().describe('How many receipts to return (default 10)'),
        start: z.number().int().min(1).optional().describe('First receipt id (default 1)'),
      },
    },
    async ({ count = 10, start = 1 }) => {
      const vault = getVault();
      const list = await vault.receipts(start, count);
      return json(
        list.map((r) => ({
          id: r.id,
          recipient: r.recipient,
          amount_xlm: fromStroops(r.amount),
          memo: r.memo,
          timestamp: r.timestamp,
          iso: new Date(r.timestamp * 1000).toISOString(),
          spent_today_after_xlm: fromStroops(r.spent_today_after),
        })),
      );
    },
  );

  return server;
}

export async function startMcpServer() {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('orbitguard MCP server listening on stdio');
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  startMcpServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
