import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signupEmailVerificationEnabled } from '../src/lib/signup-verification';

test('signup verification is on when the flag is unset (keeps existing behaviour)', () => {
  assert.equal(signupEmailVerificationEnabled({} as Record<string, string | undefined>), true);
});

test('only the exact value false switches signup verification off', () => {
  assert.equal(signupEmailVerificationEnabled({ SIGNUP_EMAIL_VERIFICATION_ENABLED: 'false' } as Record<string, string | undefined>), false);
  assert.equal(signupEmailVerificationEnabled({ SIGNUP_EMAIL_VERIFICATION_ENABLED: ' FALSE ' } as Record<string, string | undefined>), false);
});

test('anything else fails closed and keeps verification on', () => {
  for (const value of ['true', '', '0', 'no', 'fals', 'off', 'false-ish']) {
    assert.equal(signupEmailVerificationEnabled({ SIGNUP_EMAIL_VERIFICATION_ENABLED: value } as Record<string, string | undefined>), true, `value=${JSON.stringify(value)}`);
  }
});
