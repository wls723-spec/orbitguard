/**
 * OrbitGuard — SDK for the OrbitVault Soroban contract.
 *
 * Reads policy state by simulating view calls on Soroban RPC (free, no signature)
 * and submits writes (`spend`, `deposit`, `set_allowed`, ...) as prepared
 * Stellar transactions signed by the caller's keypair.
 */
import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  Address,
  nativeToScVal,
  scValToNative,
  rpc,
} from '@stellar/stellar-sdk';

export const TESTNET = {
  rpcUrl: 'https://soroban-testnet.stellar.org',
  networkPassphrase: Networks.TESTNET,
  explorer: 'https://stellar.expert/explorer/testnet',
  nativeToken: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
};

export const STROOPS_PER_XLM = 10_000_000n;

/** Contract error codes, in the same order as the `Error` enum in contracts/orbit-vault/src/lib.rs. */
export const ERROR_CODES = {
  1: { name: 'NotInitialized', reason: 'The vault has not been initialised.' },
  2: { name: 'AmountNotPositive', reason: 'The amount must be greater than zero.' },
  3: { name: 'InvalidLimits', reason: 'Limits must be positive and per-transaction limit cannot exceed the daily limit.' },
  4: { name: 'InvalidExpiry', reason: 'The expiry must be in the future (or 0 for no expiry).' },
  5: { name: 'Paused', reason: 'The owner has paused the vault.' },
  6: { name: 'Expired', reason: 'The policy has expired.' },
  7: { name: 'RecipientNotAllowed', reason: 'The recipient is not on the owner’s allowlist.' },
  8: { name: 'ExceedsPerTxLimit', reason: 'The amount is above the per-transaction limit.' },
  9: { name: 'ExceedsDailyLimit', reason: 'The amount would push today’s spending above the daily limit.' },
  10: { name: 'InsufficientVaultBalance', reason: 'The vault balance is lower than the amount.' },
  11: { name: 'ReceiptNotFound', reason: 'No receipt exists with that id.' },
  12: { name: 'VaultNotEmpty', reason: 'The vault still holds a balance.' },
};

/** Extract `#N` from a Soroban HostError string such as `HostError: Error(Contract, #8)`. */
export function parseContractErrorCode(message) {
  const m = /Error\(Contract, #(\d+)\)/.exec(String(message));
  return m ? Number(m[1]) : null;
}

export function describeContractError(code) {
  return ERROR_CODES[code] ?? { name: 'UnknownContractError', reason: `Contract error #${code}` };
}

/** "12.5" | 12.5 | 12n -> 125_000_000n stroops (7 decimal places). */
export function toStroops(xlm) {
  const s = String(xlm).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(s)) throw new Error(`Invalid XLM amount: ${xlm}`);
  const [whole, frac = ''] = s.split('.');
  return BigInt(whole) * STROOPS_PER_XLM + BigInt((frac + '0000000').slice(0, 7));
}

/** 125_000_000n -> "12.5" */
export function fromStroops(stroops) {
  const v = BigInt(stroops);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}

/** Pure, offline re-implementation of the contract's `check()` — mirrors the on-chain rules. */
export function evaluatePolicy({ policy, state, allowed, balance, amount, now }) {
  if (policy.paused) return { allowed: false, code: 5 };
  if (policy.expires_at !== 0 && now > policy.expires_at) return { allowed: false, code: 6 };
  if (amount <= 0n) return { allowed: false, code: 2 };
  const day = BigInt(Math.floor(now / 86400));
  const spentToday = state.day === day ? state.spent_today : 0n;
  if (!allowed) return { allowed: false, code: 7 };
  if (amount > policy.per_tx_limit) return { allowed: false, code: 8 };
  if (spentToday + amount > policy.daily_limit) return { allowed: false, code: 9 };
  if (balance < amount) return { allowed: false, code: 10 };
  return { allowed: true, code: 0 };
}

const addressVal = (a) => new Address(a).toScVal();
const i128Val = (n) => nativeToScVal(BigInt(n), { type: 'i128' });
const u64Val = (n) => nativeToScVal(BigInt(n), { type: 'u64' });
const u32Val = (n) => nativeToScVal(Number(n), { type: 'u32' });
const boolVal = (b) => nativeToScVal(Boolean(b), { type: 'bool' });
const stringVal = (s) => nativeToScVal(String(s), { type: 'string' });

export class OrbitVault {
  /**
   * @param {object} opts
   * @param {string} opts.contractId  OrbitVault contract id (C...)
   * @param {string} [opts.rpcUrl]    Soroban RPC URL (defaults to testnet)
   * @param {string} [opts.networkPassphrase]
   * @param {string} opts.sourceAddress  An existing account used as the simulation source
   */
  constructor({ contractId, rpcUrl = TESTNET.rpcUrl, networkPassphrase = TESTNET.networkPassphrase, sourceAddress }) {
    if (!contractId) throw new Error('contractId is required');
    if (!sourceAddress) throw new Error('sourceAddress is required');
    this.contractId = contractId;
    this.contract = new Contract(contractId);
    this.server = new rpc.Server(rpcUrl);
    this.networkPassphrase = networkPassphrase;
    this.sourceAddress = sourceAddress;
  }

  _baseTx(account) {
    return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.networkPassphrase })
      .setTimeout(60);
  }

  /** Simulate a read-only contract call. Returns { ok, value } or { ok:false, error, code }. */
  async _simulate(method, ...args) {
    const account = new Account(this.sourceAddress, '0');
    const tx = this._baseTx(account).addOperation(this.contract.call(method, ...args)).build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      return { ok: false, error: sim.error, code: parseContractErrorCode(sim.error) };
    }
    const retval = sim.result?.retval;
    return { ok: true, value: retval ? scValToNative(retval) : undefined };
  }

  async _view(method, ...args) {
    const res = await this._simulate(method, ...args);
    if (!res.ok) {
      const err = new Error(res.error);
      err.code = res.code;
      throw err;
    }
    return res.value;
  }

  /** Read the full vault snapshot: policy, state, balance, remaining budget. */
  async snapshot() {
    const [policyRaw, stateRaw, balanceRaw] = await Promise.all([
      this._view('policy'),
      this._view('state'),
      this._view('balance'),
    ]);
    const policy = normalizePolicy(policyRaw);
    const state = normalizeState(stateRaw);
    const balance = BigInt(balanceRaw);
    const remaining = policy.daily_limit - state.spent_today;
    return { policy, state, balance, remainingToday: remaining > 0n ? remaining : 0n };
  }

  async policy() {
    return normalizePolicy(await this._view('policy'));
  }

  async state() {
    return normalizeState(await this._view('state'));
  }

  async balance() {
    return BigInt(await this._view('balance'));
  }

  async allowed(recipient) {
    return Boolean(await this._view('allowed', addressVal(recipient)));
  }

  async receipt(id) {
    return normalizeReceipt(await this._view('receipt', u32Val(id)));
  }

  async receipts(start = 1, count = 25) {
    const list = await this._view('receipts', u32Val(start), u32Val(count));
    return (list ?? []).map(normalizeReceipt);
  }

  /**
   * Ask the contract itself what it would do with this spend (view simulation,
   * no transaction, no fees).
   */
  async preview(recipient, amountStroops) {
    const res = await this._simulate('preview', addressVal(recipient), i128Val(amountStroops));
    if (res.ok) return { decision: 'ACCEPT', code: 0, name: 'OK', reason: 'Within policy.' };
    const code = res.code ?? 0;
    return { decision: 'REJECT', code, ...describeContractError(code), raw: res.error };
  }

  /** Build, prepare, sign and submit a state-changing invocation; waits for the ledger result. */
  async _invoke(secret, method, ...args) {
    const kp = Keypair.fromSecret(secret);
    const account = await this.server.getAccount(kp.publicKey());
    let tx = this._baseTx(account).addOperation(this.contract.call(method, ...args)).build();
    tx = await this.server.prepareTransaction(tx);
    tx.sign(kp);
    const sent = await this.server.sendTransaction(tx);
    if (sent.status === 'ERROR') {
      throw new Error(`Transaction rejected by RPC: ${JSON.stringify(sent.errorResult ?? sent)}`);
    }
    const result = await this.server.pollTransaction(sent.hash, { attempts: 60 });
    if (result.status !== 'SUCCESS') {
      throw new Error(`Transaction ${sent.hash} ended with status ${result.status}`);
    }
    const value = result.returnValue ? scValToNative(result.returnValue) : undefined;
    return { hash: sent.hash, explorer: `${TESTNET.explorer}/tx/${sent.hash}`, value };
  }

  // ── agent ──
  async spend(agentSecret, { recipient, amount, memo = '' }) {
    const res = await this._invoke(agentSecret, 'spend', addressVal(recipient), i128Val(amount), stringVal(memo));
    return { ...res, receipt: normalizeReceipt(res.value) };
  }

  // ── owner ──
  async deposit(ownerSecret, from, amount) {
    return this._invoke(ownerSecret, 'deposit', addressVal(from), i128Val(amount));
  }

  async setAllowed(ownerSecret, recipient, allowed = true) {
    return this._invoke(ownerSecret, 'set_allowed', addressVal(recipient), boolVal(allowed));
  }

  async setPolicy(ownerSecret, { perTxLimit, dailyLimit, expiresAt = 0 }) {
    const res = await this._invoke(
      ownerSecret,
      'set_policy',
      i128Val(perTxLimit),
      i128Val(dailyLimit),
      u64Val(expiresAt),
    );
    return { ...res, policy: normalizePolicy(res.value) };
  }

  async setAgent(ownerSecret, newAgent) {
    const res = await this._invoke(ownerSecret, 'set_agent', addressVal(newAgent));
    return { ...res, policy: normalizePolicy(res.value) };
  }

  async setPaused(ownerSecret, paused) {
    return this._invoke(ownerSecret, 'set_paused', boolVal(paused));
  }

  async withdraw(ownerSecret, amount, close = false) {
    return this._invoke(ownerSecret, 'withdraw', i128Val(amount), boolVal(close));
  }
}

export function normalizePolicy(raw) {
  return {
    owner: raw.owner,
    agent: raw.agent,
    token: raw.token,
    per_tx_limit: BigInt(raw.per_tx_limit),
    daily_limit: BigInt(raw.daily_limit),
    expires_at: Number(raw.expires_at),
    paused: Boolean(raw.paused),
  };
}

export function normalizeState(raw) {
  return {
    day: BigInt(raw.day),
    spent_today: BigInt(raw.spent_today),
    total_spent: BigInt(raw.total_spent),
    receipt_count: Number(raw.receipt_count),
  };
}

export function normalizeReceipt(raw) {
  if (!raw) return null;
  return {
    id: Number(raw.id),
    recipient: raw.recipient,
    amount: BigInt(raw.amount),
    memo: raw.memo,
    timestamp: Number(raw.timestamp),
    spent_today_after: BigInt(raw.spent_today_after),
    total_spent_after: BigInt(raw.total_spent_after),
  };
}
