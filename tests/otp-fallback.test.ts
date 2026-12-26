import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFallbackConfig, evaluateFallback } from '../src/lib/otp-fallback';

const EMAIL = 'owner@example.test';
const future = '2099-01-01T00:00:00.000Z';
const now = new Date('2030-01-01T00:00:00.000Z');
const env = (overrides: Record<string, string | undefined> = {}) =>
  ({
    OTP_FALLBACK_ENABLED: 'true',
    OTP_FALLBACK_EMAIL: EMAIL,
    OTP_FALLBACK_CODE: '271403',
    OTP_FALLBACK_EXPIRES_AT: future,
    ...overrides,
  }) as unknown as NodeJS.ProcessEnv;
const customer = { email: EMAIL, isStaff: false, status: 'PENDING' };

test('config is null unless explicitly enabled and fully valid', () => {
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_ENABLED: undefined })), null);
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_ENABLED: 'false' })), null);
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_EMAIL: '' })), null);
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_CODE: '12345' })), null, 'code must be six digits');
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_CODE: 'abcdef' })), null);
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_EXPIRES_AT: 'not-a-date' })), null);
  assert.equal(readFallbackConfig(env({ OTP_FALLBACK_EXPIRES_AT: undefined })), null);
  assert.ok(readFallbackConfig(env()));
});

test('allows the configured customer with the right code and password', () => {
  const config = readFallbackConfig(env());
  const decision = evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: customer, passwordOk: true });
  assert.deepEqual(decision, { allowed: true, reason: 'ok' });
});

test('requires the account password even when the code is right', () => {
  const config = readFallbackConfig(env());
  const decision = evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: customer, passwordOk: false });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'password_mismatch');
});

test('never applies to another email', () => {
  const config = readFallbackConfig(env());
  const other = { email: 'someone@example.test', isStaff: false, status: 'PENDING' };
  const decision = evaluateFallback({ config, requestEmail: 'someone@example.test', code: '271403', now, user: other, passwordOk: true });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'email_not_allowed');
});

test('never applies to staff or administrator accounts', () => {
  const config = readFallbackConfig(env());
  const admin = { email: EMAIL, isStaff: true, status: 'ACTIVE' };
  const decision = evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: admin, passwordOk: true });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'staff_account');
});

test('rejects a wrong code, a suspended account, and a missing user', () => {
  const config = readFallbackConfig(env());
  assert.equal(evaluateFallback({ config, requestEmail: EMAIL, code: '000000', now, user: customer, passwordOk: true }).reason, 'code_mismatch');
  assert.equal(
    evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: { ...customer, status: 'SUSPENDED' }, passwordOk: true }).reason,
    'suspended',
  );
  assert.equal(evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: null, passwordOk: true }).reason, 'no_user');
});

test('stops working after the expiry time', () => {
  const config = readFallbackConfig(env({ OTP_FALLBACK_EXPIRES_AT: '2029-12-31T23:59:59.000Z' }));
  const decision = evaluateFallback({ config, requestEmail: EMAIL, code: '271403', now, user: customer, passwordOk: true });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'expired');
});

test('disabled configuration denies everything', () => {
  const decision = evaluateFallback({ config: null, requestEmail: EMAIL, code: '271403', now, user: customer, passwordOk: true });
  assert.deepEqual(decision, { allowed: false, reason: 'disabled' });
});
