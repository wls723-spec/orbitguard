import {
  Account,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  Address,
  nativeToScVal,
  scValToNative,
  rpc,
  StrKey,
} from '@stellar/stellar-sdk';
import { CONTRACT_ID, NETWORK_PASSPHRASE, READ_SOURCE, RPC_URL } from './evidence';

const STROOPS_PER_XLM = 10_000_000n;

export const ERROR_CODES: Record<number, { name: string; reason: string }> = {
  2: { name: 'AmountNotPositive', reason: 'The amount must be greater than zero.' },
  5: { name: 'Paused', reason: 'The owner has paused the vault.' },
  6: { name: 'Expired', reason: 'The policy has expired.' },
  7: { name: 'RecipientNotAllowed', reason: 'The recipient is not on the owner’s allowlist.' },
  8: { name: 'ExceedsPerTxLimit', reason: 'The amount is above the per-transaction limit.' },
  9: { name: 'ExceedsDailyLimit', reason: 'The amount would push today’s spending above the daily limit.' },
  10: { name: 'InsufficientVaultBalance', reason: 'The vault balance is lower than the amount.' },
};

export function describeError(code: number) {
  return ERROR_CODES[code] ?? { name: 'ContractError', reason: `Contract error #${code}` };
}

export function parseContractErrorCode(message: string): number | null {
  const m = /Error\(Contract, #(\d+)\)/.exec(String(message));
  return m ? Number(m[1]) : null;
}

export function fromStroops(stroops: bigint): string {
  const neg = stroops < 0n;
  const abs = neg ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}

export function toStroops(xlm: string): bigint | null {
  const s = String(xlm).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return BigInt(whole) * STROOPS_PER_XLM + BigInt((frac + '0000000').slice(0, 7));
}

export function isValidAccount(address: string): boolean {
  try {
    return StrKey.isValidEd25519PublicKey(address);
  } catch {
    return false;
  }
}

function getServer() {
  return new rpc.Server(RPC_URL);
}

function getContract() {
  return new Contract(CONTRACT_ID);
}

type SimResult = { ok: true; value: unknown } | { ok: false; error: string; code: number | null };

async function simulate(method: string, ...args: ReturnType<typeof nativeToScVal>[]): Promise<SimResult> {
  const server = getServer();
  const account = new Account(READ_SOURCE, '0');
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(getContract().call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    return { ok: false, error: sim.error, code: parseContractErrorCode(sim.error) };
  }
  const retval = sim.result?.retval;
  return { ok: true, value: retval ? scValToNative(retval) : undefined };
}

export interface Snapshot {
  contractId: string;
  owner: string;
  agent: string;
  token: string;
  paused: boolean;
  expires_at: number;
  per_tx_limit: string;
  daily_limit: string;
  spent_today: string;
  remaining_today: string;
  total_spent: string;
  balance: string;
  receipt_count: number;
  utc_day: number;
  read_at: string;
}

export interface ReceiptView {
  id: number;
  recipient: string;
  amount: string;
  memo: string;
  timestamp: number;
  iso: string;
  spent_today_after: string;
  total_spent_after: string;
}

type RawPolicy = {
  owner: string;
  agent: string;
  token: string;
  per_tx_limit: bigint | string;
  daily_limit: bigint | string;
  expires_at: bigint | string | number;
  paused: boolean;
};
type RawState = {
  day: bigint | string | number;
  spent_today: bigint | string;
  total_spent: bigint | string;
  receipt_count: bigint | string | number;
};
type RawReceipt = {
  id: bigint | string | number;
  recipient: string;
  amount: bigint | string;
  memo: string;
  timestamp: bigint | string | number;
  spent_today_after: bigint | string;
  total_spent_after: bigint | string;
};

export async function readSnapshot(): Promise<Snapshot> {
  const [p, s, b] = await Promise.all([
    simulate('policy'),
    simulate('state'),
    simulate('balance'),
  ]);
  if (!p.ok) throw new Error(`policy() simulation failed: ${p.error}`);
  if (!s.ok) throw new Error(`state() simulation failed: ${s.error}`);
  if (!b.ok) throw new Error(`balance() simulation failed: ${b.error}`);

  const policy = p.value as RawPolicy;
  const state = s.value as RawState;
  const balance = BigInt(b.value as bigint | string);
  const spent = BigInt(state.spent_today);
  const daily = BigInt(policy.daily_limit);
  const remaining = daily - spent;

  return {
    contractId: CONTRACT_ID,
    owner: policy.owner,
    agent: policy.agent,
    token: policy.token,
    paused: Boolean(policy.paused),
    expires_at: Number(policy.expires_at),
    per_tx_limit: fromStroops(BigInt(policy.per_tx_limit)),
    daily_limit: fromStroops(daily),
    spent_today: fromStroops(spent),
    remaining_today: fromStroops(remaining > 0n ? remaining : 0n),
    total_spent: fromStroops(BigInt(state.total_spent)),
    balance: fromStroops(balance),
    receipt_count: Number(state.receipt_count),
    utc_day: Number(state.day),
    read_at: new Date().toISOString(),
  };
}

export async function readReceipts(start = 1, count = 20): Promise<ReceiptView[]> {
  const res = await simulate('receipts', nativeToScVal(start, { type: 'u32' }), nativeToScVal(count, { type: 'u32' }));
  if (!res.ok) throw new Error(`receipts() simulation failed: ${res.error}`);
  const list = (res.value as RawReceipt[] | undefined) ?? [];
  return list.map((r) => ({
    id: Number(r.id),
    recipient: r.recipient,
    amount: fromStroops(BigInt(r.amount)),
    memo: r.memo,
    timestamp: Number(r.timestamp),
    iso: new Date(Number(r.timestamp) * 1000).toISOString(),
    spent_today_after: fromStroops(BigInt(r.spent_today_after)),
    total_spent_after: fromStroops(BigInt(r.total_spent_after)),
  }));
}

export interface PreviewView {
  decision: 'ACCEPT' | 'REJECT';
  code: number;
  name: string;
  reason: string;
  recipient: string;
  amount: string;
  simulated_at: string;
}

export async function previewSpend(recipient: string, amount: bigint): Promise<PreviewView> {
  const res = await simulate(
    'preview',
    new Address(recipient).toScVal(),
    nativeToScVal(amount, { type: 'i128' }),
  );
  const stamp = new Date().toISOString();
  if (res.ok) {
    return {
      decision: 'ACCEPT',
      code: 0,
      name: 'OK',
      reason: 'Every rule passes: allowlisted recipient, within the per-transaction and daily limits.',
      recipient,
      amount: fromStroops(amount),
      simulated_at: stamp,
    };
  }
  const code = res.code ?? 0;
  const d = describeError(code);
  return {
    decision: 'REJECT',
    code,
    name: d.name,
    reason: d.reason,
    recipient,
    amount: fromStroops(amount),
    simulated_at: stamp,
  };
}
