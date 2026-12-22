/**
 * Public, on-chain facts about the OrbitGuard testnet deployment.
 * Nothing here is secret: every value is visible on Stellar Expert.
 */

export const CONTRACT_ID = process.env.NEXT_PUBLIC_ORBIT_CONTRACT_ID ?? 'CAHPNSI6KJWHQB6YHBBLFAZ2RGF4P4YSXKJBT4TPV5N5TQ7YA4AYKM6F';
export const WASM_HASH = '4398877485adda43822cd59cba7f395e57675c56805b6a2ae6ce750c4dfa6f59';
export const RPC_URL = process.env.ORBIT_RPC_URL ?? 'https://soroban-testnet.stellar.org';
export const NETWORK_PASSPHRASE = process.env.ORBIT_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';
/** An existing testnet account used as the source of read-only simulations. */
export const READ_SOURCE = process.env.ORBIT_READ_SOURCE ?? 'GCDX2QP6OJNJJAOFGM36IDRPLCMLUJ3TB25WCBRG7YZJLMET5ZMJ6WWU';

export const EXPLORER = 'https://stellar.expert/explorer/testnet';
export const XLM_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export const ACCOUNTS = {
  owner: 'GCDX2QP6OJNJJAOFGM36IDRPLCMLUJ3TB25WCBRG7YZJLMET5ZMJ6WWU',
  agent: 'GDKXCXWXMWBPU4TDZSUKMYJNS6YZ5YZJGEXDO4ICFVO5O6KO5V3YDQ4D',
  vendorA: 'GAJFUEQFR5NPQZXQLJD6IS5LF66IAPNPFDTBMOIY5HCB2M7Q7BTIVSAP',
  vendorB: 'GDEBCHXKAGD266VN2SMPT37IR3STKF6FEKOZB7BQWCSYVOTPJ4IJ477O',
  stranger: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
} as const;

export type AccountKey = keyof typeof ACCOUNTS;

export function labelFor(address: string): string {
  switch (address) {
    case ACCOUNTS.vendorA:
      return 'Vendor A · model API';
    case ACCOUNTS.vendorB:
      return 'Vendor B · price oracle';
    case ACCOUNTS.owner:
      return 'Owner';
    case ACCOUNTS.agent:
      return 'Agent';
    default:
      return 'Unknown address';
  }
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export interface EvidenceTx {
  hash: string;
  label: string;
  detail: string;
  kind: 'deploy' | 'owner' | 'spend';
}

export const TXS: EvidenceTx[] = [
  {
    hash: 'a4031c6ef3c8bb4c6cd78be3fb3ee2e436c24d0051501e3b7047b4dcaced277c',
    label: 'Upload WASM',
    detail: 'orbit_vault.wasm installed on testnet (20 KB)',
    kind: 'deploy',
  },
  {
    hash: 'aa0e7bddf08b6017801598150e21d5226774b51782171dde493c34667873baeb',
    label: 'Deploy vault',
    detail: 'Constructor: owner, agent, XLM SAC, 10 XLM per tx / 25 XLM per day',
    kind: 'deploy',
  },
  {
    hash: 'a30c5eb47721d1ced97a890ed9aea3ce9214376fa24eb10b9152aa95ea77cfcb',
    label: 'Deposit 100 XLM',
    detail: 'Owner funds the vault',
    kind: 'owner',
  },
  {
    hash: '492e4c7a1fe2ed414ffe35979bc85b727e46f1ebc597bc1931006bc45af61236',
    label: 'Allow vendor A',
    detail: 'set_allowed(vendor A, true)',
    kind: 'owner',
  },
  {
    hash: 'ce72ebcb11e8ee228ce3f7822b05b33a712d64b1292859a02d6916d5e18685a9',
    label: 'Allow vendor B',
    detail: 'set_allowed(vendor B, true)',
    kind: 'owner',
  },
  {
    hash: 'd6cc24ee653b42bc79b69bf211cef80580a75ed7cafa9cae08ac9116f9fd150a',
    label: 'Spend #1 · 5 XLM',
    detail: 'Vendor A · memo "api-credits-1042"',
    kind: 'spend',
  },
  {
    hash: '47bdc9696b18fac32efa1ea3b52a096616d9b8d530267f7e60a9f50e57fc9e3b',
    label: 'Spend #2 · 4 XLM',
    detail: 'Vendor B · memo "price-oracle-batch-7"',
    kind: 'spend',
  },
  {
    hash: 'b5f97059fe14be4a4bb9c6ad67c477ba49af94d79a7c26080a3dc52c7a3b6655',
    label: 'Spend #3 · 10 XLM',
    detail: 'Vendor A · memo "batch-inference-88"',
    kind: 'spend',
  },
  {
    hash: 'bb3d635358f6076b09f1c73db9194bf5d0f9881347e6d65683d3c3cdb6a86b6a',
    label: 'Spend #4 · 6 XLM',
    detail: 'Vendor B · memo "oracle-feed-topup" — reaches the 25 XLM daily cap',
    kind: 'spend',
  },
  {
    hash: '25288892ee2113e528f2b8b3f730da542967790de9b471bd4b956a5b9b64857b',
    label: 'Pause vault',
    detail: 'set_paused(true) by the owner',
    kind: 'owner',
  },
  {
    hash: '18a86458b2f2ee401d00068309ce654989a768ab86382e8bc9a738db22e35d81',
    label: 'Resume vault',
    detail: 'set_paused(false) by the owner',
    kind: 'owner',
  },
  {
    hash: '543cdb10b7f7b6af45ecaf81578875a23e9f16b6ec5f79659489fc30830eb3bd',
    label: 'Update policy',
    detail: 'set_policy: per-tx 50 XLM, daily 200 XLM, no expiry',
    kind: 'owner',
  },
  {
    hash: 'b9463d3ceda076478a4da39181c907fac4a8bc3b2e078ae4077ddd97c65c96d4',
    label: 'Spend #5 · 1.5 XLM',
    detail: 'Executed by the OrbitGuard CLI (orbitguard spend) · Vendor B · memo "cli-smoke-test"',
    kind: 'spend',
  },
];

/** Receipt id -> transaction hash (receipts are emitted by the `spend` transactions above). */
export const RECEIPT_TX: Record<number, string> = {
  1: 'd6cc24ee653b42bc79b69bf211cef80580a75ed7cafa9cae08ac9116f9fd150a',
  2: '47bdc9696b18fac32efa1ea3b52a096616d9b8d530267f7e60a9f50e57fc9e3b',
  3: 'b5f97059fe14be4a4bb9c6ad67c477ba49af94d79a7c26080a3dc52c7a3b6655',
  4: 'bb3d635358f6076b09f1c73db9194bf5d0f9881347e6d65683d3c3cdb6a86b6a',
  5: 'b9463d3ceda076478a4da39181c907fac4a8bc3b2e078ae4077ddd97c65c96d4',
};

export interface RejectedAttempt {
  attempted: string;
  code: number;
  name: string;
  context: string;
}

/** Attempts that the contract rejected during simulation — no transaction was ever signed or submitted. */
export const REJECTED_ATTEMPTS: RejectedAttempt[] = [
  { attempted: '11 XLM → vendor A', code: 8, name: 'ExceedsPerTxLimit', context: 'Policy at the time: 10 XLM per tx' },
  { attempted: '1 XLM → unknown address', code: 7, name: 'RecipientNotAllowed', context: 'Address never allowlisted' },
  { attempted: '10 XLM → vendor A', code: 9, name: 'ExceedsDailyLimit', context: '19 XLM already spent that UTC day (25 XLM cap)' },
  { attempted: '1 XLM → vendor A', code: 9, name: 'ExceedsDailyLimit', context: 'Daily cap already reached at 25 XLM' },
  { attempted: '1 XLM while paused', code: 5, name: 'Paused', context: 'Owner had called set_paused(true)' },
];

export const ERROR_TABLE: { code: number; name: string; meaning: string }[] = [
  { code: 2, name: 'AmountNotPositive', meaning: 'Amount must be greater than zero.' },
  { code: 5, name: 'Paused', meaning: 'The owner has paused the vault.' },
  { code: 6, name: 'Expired', meaning: 'The policy expiry has passed.' },
  { code: 7, name: 'RecipientNotAllowed', meaning: 'Recipient is not on the owner’s allowlist.' },
  { code: 8, name: 'ExceedsPerTxLimit', meaning: 'Amount is above the per-transaction limit.' },
  { code: 9, name: 'ExceedsDailyLimit', meaning: 'Amount would push today’s spend above the daily limit.' },
  { code: 10, name: 'InsufficientVaultBalance', meaning: 'The vault holds less than the amount.' },
];
