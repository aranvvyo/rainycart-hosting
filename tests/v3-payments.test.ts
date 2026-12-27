import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapCryptoStatus, normaliseProviderStatus, cryptoStatusLabel } from '../src/lib/payments/crypto-status';
import { formatMoney, roundMoney } from '../src/lib/format';

test('crypto status mapping covers all provider states', () => {
  assert.equal(mapCryptoStatus('waiting').internal, 'PENDING');
  assert.equal(mapCryptoStatus('confirming').internal, 'PENDING');
  assert.equal(mapCryptoStatus('confirmed').internal, 'PENDING');
  assert.equal(mapCryptoStatus('confirmed').settle, false);
  assert.equal(mapCryptoStatus('finished').internal, 'SUCCESS');
  assert.equal(mapCryptoStatus('finished').settle, true);
  assert.equal(mapCryptoStatus('partially_paid').internal, 'UNDERPAID');
  assert.equal(mapCryptoStatus('partially_paid').terminal, true);
  assert.equal(mapCryptoStatus('failed').internal, 'FAILED');
  assert.equal(mapCryptoStatus('expired').internal, 'EXPIRED');
  assert.equal(mapCryptoStatus('refunded').internal, 'REFUNDED');
  assert.equal(mapCryptoStatus('cancelled').internal, 'CANCELLED');
  assert.equal(mapCryptoStatus('something_new').internal, null);
  assert.equal(mapCryptoStatus('something_new').settle, false);
});

test('provider status normalisation handles casing, spaces and aliases', () => {
  assert.equal(normaliseProviderStatus('  WaitInG  '), 'waiting');
  assert.equal(normaliseProviderStatus('Canceled'), 'cancelled');
  assert.equal(normaliseProviderStatus('CANCELLED'), 'cancelled');
  assert.equal(normaliseProviderStatus('Partially Paid'), 'partially_paid');
  assert.equal(normaliseProviderStatus(null), 'unknown');
  assert.equal(cryptoStatusLabel('cancelled'), 'Cancelled');
  assert.equal(cryptoStatusLabel('waiting'), 'Waiting for payment');
});

test('INR amounts use rupee symbol and Indian digit grouping', () => {
  const text = formatMoney(123456.78, 'INR');
  assert.ok(text.includes('₹'), `expected rupee symbol in ${text}`);
  assert.ok(text.includes('1,23,456.78'), `expected Indian grouping in ${text}`);
});

test('money rounding avoids floating-point drift', () => {
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(19.005), 19.01);
  // Example conversion: 10.00 USD base at 88.50 INR per USD.
  const inr = roundMoney(10 * 88.5);
  assert.equal(inr, 885);
  assert.equal(formatMoney(inr, 'INR', { decimals: 2 }).includes('885.00'), true);
});
