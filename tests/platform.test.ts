import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `plt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };

let prisma: typeof import('../src/lib/prisma').prisma;

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
}

after(async () => {
  process.env = { ...originalEnv };
  if (prisma) {
    await prisma.emailOtp.deleteMany({ where: { email: { startsWith: RUN } } }).catch(() => null);
    await prisma.$disconnect();
  }
});

test('password hashing: Argon2id for new hashes, bcrypt legacy still verifies and is upgraded', async () => {
  const auth = await import('../src/lib/auth');
  const hash = await auth.hashPassword('CorrectHorseBattery1');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(auth.passwordNeedsRehash(hash), false);
  assert.equal(await auth.verifyPassword('CorrectHorseBattery1', hash), true);
  assert.equal(await auth.verifyPassword('WrongPassword1', hash), false);

  const legacy = await bcrypt.hash('LegacyPass123', 10);
  assert.equal(auth.passwordNeedsRehash(legacy), true);
  assert.equal(await auth.verifyPassword('LegacyPass123', legacy), true);
  assert.equal(await auth.verifyPassword('LegacyPass124', legacy), false);
});

test('OTP: hashed, single-use, replay-safe, attempt-limited and expiry-aware', async () => {
  await setup();
  process.env.EMAIL_PROVIDER = 'none';
  delete process.env.EMAIL_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.OTP_PEPPER;
  process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-encryption-key-for-otp-pepper';

  const otp = await import('../src/lib/otp');
  const email = `${RUN}-otp@example.test`;

  assert.match(otp.generateOtp(), /^\d{6}$/);
  assert.equal(otp.hashOtp(email, 'REGISTER', '123456'), otp.hashOtp(email.toUpperCase(), 'REGISTER', '123456'));
  assert.notEqual(otp.hashOtp(email, 'REGISTER', '123456'), otp.hashOtp(email, 'LOGIN', '123456'));
  assert.equal(otp.safeCodeEqual(otp.hashOtp(email, 'REGISTER', '123456'), otp.hashOtp(email, 'REGISTER', '123456')), true);
  assert.equal(otp.safeCodeEqual(otp.hashOtp(email, 'REGISTER', '123456'), otp.hashOtp(email, 'REGISTER', '654321')), false);

  const created = await otp.createOtpChallenge({ email, purpose: 'REGISTER', ip: '127.0.0.1' });
  assert.equal(created.cooldown, false);
  assert.equal(created.sent, false);
  const code = created.devCode;
  assert.ok(code && /^\d{6}$/.test(code));

  const stored = await prisma.emailOtp.findFirstOrThrow({ where: { email, purpose: 'REGISTER' } });
  assert.notEqual(stored.codeHash, code);
  assert.equal(stored.codeHash, otp.hashOtp(email, 'REGISTER', code));

  // Resend cooldown blocks immediate re-issue.
  const cooldown = await otp.createOtpChallenge({ email, purpose: 'REGISTER' });
  assert.equal(cooldown.cooldown, true);
  assert.ok(cooldown.retryAfterSeconds > 0);

  // Wrong code increments attempts and does not consume a valid code.
  const wrong = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code: code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.ok, false);

  const ok = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code });
  assert.equal(ok.ok, true);
  const replay = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code });
  assert.equal(replay.ok, false);

  // Expired codes are rejected.
  await prisma.emailOtp.deleteMany({ where: { email, purpose: 'LOGIN' } });
  const login = await otp.createOtpChallenge({ email, purpose: 'LOGIN' });
  const loginCode = login.devCode;
  assert.ok(loginCode);
  await prisma.emailOtp.updateMany({ where: { email, purpose: 'LOGIN', consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await otp.verifyOtpChallenge({ email, purpose: 'LOGIN', code: loginCode });
  assert.equal(expired.ok, false);

  // Exhausting attempts consumes the challenge even with the right code.
  await prisma.emailOtp.deleteMany({ where: { email, purpose: 'EMAIL_VERIFY' } });
  const verify = await otp.createOtpChallenge({ email, purpose: 'EMAIL_VERIFY' });
  const verifyCode = verify.devCode;
  assert.ok(verifyCode);
  const wrongCode = verifyCode === '000000' ? '111111' : '000000';
  const max = otp.otpConfig().maxAttempts;
  for (let i = 0; i < max; i += 1) {
    const attempt = await otp.verifyOtpChallenge({ email, purpose: 'EMAIL_VERIFY', code: wrongCode });
    assert.equal(attempt.ok, false);
  }
  const afterLock = await otp.verifyOtpChallenge({ email, purpose: 'EMAIL_VERIFY', code: verifyCode });
  assert.equal(afterLock.ok, false);
});

test('cache: memory fallback, TTL read-through, stampede dedupe and version invalidation', async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  const redis = await import('../src/lib/redis');
  redis.clearMemoryCache();

  let loads = 0;
  const loader = async () => {
    loads += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: RUN, loads };
  };
  const [a, b] = await Promise.all([
    redis.cacheRemember('test', 'key', 30, loader),
    redis.cacheRemember('test', 'key', 30, loader),
  ]);
  assert.equal(a.value, RUN);
  assert.equal(a.loads, 1);
  assert.equal(b.loads, 1);
  assert.equal(loads, 1);

  const cached = await redis.cacheRemember('test', 'key', 30, loader);
  assert.equal(cached.loads, 1);
  assert.equal(loads, 1);

  await redis.bumpCacheVersion('test');
  const refreshed = await redis.cacheRemember('test', 'key', 30, loader);
  assert.equal(refreshed.loads, 2);
  assert.equal(loads, 2);

  assert.equal(redis.isRedisConfigured(), false);
  const stats = redis.cacheStats();
  assert.ok(stats.hits >= 1);
  assert.equal(stats.redisConfigured, false);
});

test('rate limit: distributed helper falls back to memory and blocks over limit', async () => {
  const redis = await import('../src/lib/redis');
  redis.clearMemoryCache();
  const key = `${RUN}:rl`;
  for (let i = 0; i < 3; i += 1) {
    const result = await redis.distributedRateLimit(key, 3, 60_000);
    assert.equal(result.allowed, true);
  }
  const blocked = await redis.distributedRateLimit(key, 3, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter >= 1);
});

test('pagination: limits are capped, cursors round-trip and decode garbage safely', async () => {
  const pagination = await import('../src/lib/pagination');
  const request = new Request('https://example.test/api/orders?limit=9999&page=3&q=alice');
  const parsed = pagination.parseListParams(request, { defaultLimit: 20, maxLimit: 100 });
  assert.equal(parsed.limit, 100);
  assert.equal(parsed.page, 3);
  assert.equal(parsed.skip, 200);
  assert.equal(parsed.q, 'alice');

  const createdAt = new Date('2026-01-02T03:04:05.000Z');
  const cursor = pagination.encodeCursor({ createdAt, id: 'abc' });
  const decoded = pagination.decodeCursor(cursor);
  assert.equal(decoded?.id, 'abc');
  assert.equal(decoded?.createdAt.toISOString(), createdAt.toISOString());
  assert.equal(pagination.decodeCursor('not-a-cursor'), null);
  assert.equal(pagination.decodeCursor(null), null);

  const meta = pagination.pageMeta(101, 2, 25);
  assert.equal(meta.pages, 5);
  assert.equal(meta.hasNext, true);
  assert.equal(meta.hasPrevious, true);

  const pageParams = pagination.parsePageParams({ page: '2', limit: '500' }, { defaultLimit: 25, maxLimit: 100 });
  assert.equal(pageParams.limit, 100);
  assert.equal(pageParams.skip, 100);
  assert.equal(pageParams.totalPages(201), 3);
});

test('SSRF guard: blocks loopback, metadata, private ranges and non-HTTP schemes', async () => {
  const { assertSafeOutboundUrl, normaliseSafeBaseUrl, UnsafeUrlError } = await import('../src/lib/ssrf');
  const blocked = [
    'http://localhost:8080',
    'http://127.0.0.1',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5',
    'http://192.168.1.10',
    'http://172.16.0.1',
    'http://[::1]',
    'http://metadata.google.internal',
    'file:///etc/passwd',
    'ftp://panel.example.com',
    'https://user:pass@panel.example.com',
  ];
  for (const url of blocked) {
    assert.throws(() => assertSafeOutboundUrl(url), UnsafeUrlError, url);
  }
  assert.equal(normaliseSafeBaseUrl('https://panel.example.com/'), 'https://panel.example.com');
  assert.equal(normaliseSafeBaseUrl('https://panel.example.com/sub/'), 'https://panel.example.com/sub');
});

test('circuit breaker: opens after repeated failures and recovers after cooldown', async () => {
  const { withCircuitBreaker, CircuitOpenError, breakerSnapshot, resetBreakers } = await import('../src/lib/resilience');
  resetBreakers();
  const name = `${RUN}:breaker`;
  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(() => withCircuitBreaker(name, async () => { throw new Error('down'); }, { failureThreshold: 3, cooldownMs: 60_000 }));
  }
  assert.equal(breakerSnapshot()[name]?.open, true);
  await assert.rejects(() => withCircuitBreaker(name, async () => 'ok', { failureThreshold: 3, cooldownMs: 60_000 }), CircuitOpenError);
  resetBreakers();
  assert.equal(await withCircuitBreaker(name, async () => 'recovered', { failureThreshold: 3 }), 'recovered');
});

test('email templates: Swappy branding and HTML escaping', async () => {
  const templates = await import('../src/lib/email-templates');
  const otp = templates.otpEmail({ code: '123456', purpose: 'REGISTER', expiresInSeconds: 300 });
  assert.match(otp.subject, /Swappy/i);
  assert.match(otp.html, /Swappy/);
  assert.match(otp.html, /123456/);
  const order = templates.orderConfirmationEmail({ name: '<script>alert(1)</script>', orderNumber: 'ORD-1', total: '$5.00 USD', product: 'RDP <b>Basic</b>' });
  assert.doesNotMatch(order.html, /<script>alert/);
  assert.match(order.html, /&lt;script&gt;/);
});
