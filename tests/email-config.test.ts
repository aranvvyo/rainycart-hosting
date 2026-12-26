import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EMAIL_FROM, emailApiKey, emailApiKeySource, emailFrom, emailNotConfiguredReason } from '../src/lib/email-config';

const KEYS = ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'RESEND_API_KEY', 'EMAIL_FROM'] as const;

function withEnv(values: Partial<Record<(typeof KEYS)[number], string>>, fn: () => void) {
  const saved: Record<string, string | undefined> = {};
  for (const key of KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  Object.assign(process.env, values);
  try {
    fn();
  } finally {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('EMAIL_API_KEY is the primary key name', () => {
  withEnv({ EMAIL_API_KEY: 'k_primary' }, () => {
    assert.equal(emailApiKeySource(), 'EMAIL_API_KEY');
    assert.equal(emailApiKey(), 'k_primary');
    assert.equal(emailNotConfiguredReason(), null);
  });
});

test('RESEND_API_KEY is accepted only as a legacy fallback', () => {
  withEnv({ RESEND_API_KEY: 'k_legacy' }, () => {
    assert.equal(emailApiKeySource(), 'RESEND_API_KEY');
    assert.equal(emailApiKey(), 'k_legacy');
  });
  withEnv({ EMAIL_API_KEY: 'k_primary', RESEND_API_KEY: 'k_legacy' }, () => {
    assert.equal(emailApiKey(), 'k_primary');
  });
});

test('blank key values do not count as configured, and the reason names the variable only', () => {
  withEnv({ EMAIL_API_KEY: '   ' }, () => {
    assert.equal(emailApiKeySource(), null);
    assert.match(emailNotConfiguredReason() ?? '', /EMAIL_API_KEY/);
    assert.ok(!(emailNotConfiguredReason() ?? '').includes('   '));
  });
});

test('a non-resend EMAIL_PROVIDER is reported without echoing its value', () => {
  withEnv({ EMAIL_PROVIDER: 'smtp-secret-looking-value', EMAIL_API_KEY: 'k' }, () => {
    const reason = emailNotConfiguredReason() ?? '';
    assert.match(reason, /EMAIL_PROVIDER/);
    assert.ok(!reason.includes('smtp-secret-looking-value'));
  });
});

test('sender falls back to the default when EMAIL_FROM is blank', () => {
  withEnv({ EMAIL_FROM: '  ' }, () => assert.equal(emailFrom(), DEFAULT_EMAIL_FROM));
  withEnv({ EMAIL_FROM: 'Swappy <hello@example.com>' }, () => assert.equal(emailFrom(), 'Swappy <hello@example.com>'));
});
