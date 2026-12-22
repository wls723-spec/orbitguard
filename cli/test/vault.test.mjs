import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toStroops,
  fromStroops,
  parseContractErrorCode,
  describeContractError,
  evaluatePolicy,
} from '../src/vault.mjs';

const XLM = 10_000_000n;

test('toStroops / fromStroops round-trip decimal XLM amounts', () => {
  assert.equal(toStroops('1'), 1n * XLM);
  assert.equal(toStroops('12.5'), 125_000_000n);
  assert.equal(toStroops('0.0000001'), 1n);
  assert.equal(toStroops('100'), 1_000_000_000n);
  assert.equal(fromStroops(125_000_000n), '12.5');
  assert.equal(fromStroops(1n), '0.0000001');
  assert.equal(fromStroops(0n), '0');
  assert.equal(fromStroops(toStroops('26.5000000')), '26.5');
  assert.throws(() => toStroops('abc'));
  assert.throws(() => toStroops('-1'));
  assert.throws(() => toStroops('1.12345678'));
});

test('parseContractErrorCode reads Soroban HostError strings', () => {
  assert.equal(parseContractErrorCode('HostError: Error(Contract, #8)'), 8);
  assert.equal(parseContractErrorCode('HostError: Error(Contract, #9)\nError(Contract, #9): escalating'), 9);
  assert.equal(parseContractErrorCode('some other failure'), null);
  assert.equal(describeContractError(8).name, 'ExceedsPerTxLimit');
  assert.equal(describeContractError(7).name, 'RecipientNotAllowed');
});

const base = () => ({
  policy: { paused: false, expires_at: 0, per_tx_limit: 10n * XLM, daily_limit: 25n * XLM },
  state: { day: 20809n, spent_today: 20n * XLM },
  allowed: true,
  balance: 75n * XLM,
  amount: 5n * XLM,
  now: 20809 * 86400 + 600,
});

test('evaluatePolicy accepts a spend inside every rule', () => {
  assert.deepEqual(evaluatePolicy(base()), { allowed: true, code: 0 });
});

test('evaluatePolicy mirrors each contract error code', () => {
  assert.equal(evaluatePolicy({ ...base(), policy: { ...base().policy, paused: true } }).code, 5);
  assert.equal(evaluatePolicy({ ...base(), policy: { ...base().policy, expires_at: 1 } }).code, 6);
  assert.equal(evaluatePolicy({ ...base(), amount: 0n }).code, 2);
  assert.equal(evaluatePolicy({ ...base(), allowed: false }).code, 7);
  assert.equal(evaluatePolicy({ ...base(), amount: 11n * XLM }).code, 8);
  assert.equal(evaluatePolicy({ ...base(), amount: 6n * XLM }).code, 9);
  assert.equal(evaluatePolicy({ ...base(), balance: 4n * XLM }).code, 10);
});

test('evaluatePolicy rolls the daily counter at UTC midnight', () => {
  const nextDay = { ...base(), now: 20810 * 86400 + 1 };
  assert.deepEqual(evaluatePolicy(nextDay), { allowed: true, code: 0 });
  // A 10 XLM spend (the per-tx cap) fits the 25 XLM daily cap again after the rollover,
  // even though the old day's counter said 20 XLM was already spent.
  assert.deepEqual(evaluatePolicy({ ...nextDay, amount: 10n * XLM }), { allowed: true, code: 0 });
  assert.equal(evaluatePolicy({ ...nextDay, amount: 10n * XLM, state: { day: 20809n, spent_today: 20n * XLM } }).allowed, true);
});
