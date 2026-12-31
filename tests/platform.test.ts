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
const originalFetch = globalThis.fetch;

let prisma: typeof import('../src/lib/prisma').prisma;
let emailLib: typeof import('../src/lib/email');
let captured: { to: string; subject: string; html: string; text?: string }[] = [];
let mailCounter = 0;

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
  if (!emailLib) emailLib = await import('../src/lib/email');
}

/** Points the email sender at a mock Resend endpoint and records every message in the test hook. */
async function enableMockEmail() {
  await setup();
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.EMAIL_API_KEY = 're_test_secret_key_1234567890';
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_FROM = 'Swappy Hosting <noreply@verified.test>';
  process.env.EMAIL_API_BASE_URL = 'https://mock.resend.test';
  process.env.EMAIL_RETRY_BASE_MS = '1';
  process.env.EMAIL_MAX_ATTEMPTS = '3';
  process.env.EMAIL_TIMEOUT_MS = '2000';
  process.env.APP_URL = 'http://localhost:3000';
  delete (process.env as Record<string, string | undefined>).NODE_ENV;
  captured = [];
  emailLib.__setEmailCaptureForTests((mail) => captured.push(mail));
  globalThis.fetch = (async () => {
    mailCounter += 1;
    return new Response(JSON.stringify({ id: `email_test_${mailCounter}` }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

function codeFromLatestEmail(): string {
  const mail = captured[captured.length - 1];
  assert.ok(mail, 'an email must have been sent');
  const match = mail.html.match(/>(\d{6})</);
  assert.ok(match?.[1], 'email must contain the six-digit code');
  return match[1];
}

function inviteTokenFromLatestEmail(): string {
  const mail = captured[captured.length - 1];
  assert.ok(mail, 'an invite email must have been sent');
  const match = mail.html.match(/\/staff-invite\?token=([A-Za-z0-9_-]+)/);
  assert.ok(match?.[1], 'invite email must contain the one-time link');
  return match[1];
}

after(async () => {
  globalThis.fetch = originalFetch;
  emailLib?.__setEmailCaptureForTests(null);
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
  await enableMockEmail();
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
  assert.equal(created.sent, true);
  assert.equal(/\b\d{6}\b/.test(JSON.stringify(created)), false, 'the API result must never include the code');
  const code = codeFromLatestEmail();
  assert.match(code, /^\d{6}$/);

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
  captured.length = 0;
  const login = await otp.createOtpChallenge({ email, purpose: 'LOGIN' });
  assert.equal(login.sent, true);
  const loginCode = codeFromLatestEmail();
  await prisma.emailOtp.updateMany({ where: { email, purpose: 'LOGIN', consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await otp.verifyOtpChallenge({ email, purpose: 'LOGIN', code: loginCode });
  assert.equal(expired.ok, false);

  // Exhausting attempts consumes the challenge even with the right code.
  await prisma.emailOtp.deleteMany({ where: { email, purpose: 'EMAIL_VERIFY' } });
  captured.length = 0;
  const verify = await otp.createOtpChallenge({ email, purpose: 'EMAIL_VERIFY' });
  assert.equal(verify.sent, true);
  const verifyCode = codeFromLatestEmail();
  const wrongCode = verifyCode === '000000' ? '111111' : '000000';
  const max = otp.otpConfig().maxAttempts;
  for (let i = 0; i < max; i += 1) {
    const attempt = await otp.verifyOtpChallenge({ email, purpose: 'EMAIL_VERIFY', code: wrongCode });
    assert.equal(attempt.ok, false);
  }
  const afterLock = await otp.verifyOtpChallenge({ email, purpose: 'EMAIL_VERIFY', code: verifyCode });
  assert.equal(afterLock.ok, false);
  emailLib.__setEmailCaptureForTests(null);
  globalThis.fetch = originalFetch;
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

test('ticket attachments: validates type, size, encoding and file names', async () => {
  const { parseTicketAttachment, MAX_ATTACHMENT_BYTES } = await import('../src/lib/ticket-files');
  assert.equal(parseTicketAttachment(null), null);
  assert.equal(parseTicketAttachment({ name: 'x.txt', mime: 'text/plain', dataBase64: '' }), null);
  // Magic bytes must match the declared type; a real PNG signature is required.
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ok = parseTicketAttachment({ name: 'screen.png', mime: 'image/png', dataBase64: pngHeader.toString('base64') });
  assert.ok(ok);
  assert.equal(ok?.mime, 'image/png');
  assert.equal(ok?.size, 8);
  assert.match(ok?.name ?? '', /^[0-9a-f-]{36}\.png$/);
  const unsafeName = parseTicketAttachment({ name: '../../evil\r\n.txt', mime: 'text/plain', dataBase64: Buffer.from('hello').toString('base64') });
  assert.equal(unsafeName?.name.includes('/'), false);
  assert.equal(unsafeName?.name.includes('\r'), false);
  assert.throws(() => parseTicketAttachment({ name: 'virus.exe', mime: 'application/x-msdownload', dataBase64: Buffer.from('x').toString('base64') }), /Unsupported attachment type/);
  assert.throws(() => parseTicketAttachment({ name: 'x.txt', mime: 'text/plain', dataBase64: 'not base64!!!' }), /encoding is invalid/);
  const big = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 1).toString('base64');
  assert.throws(() => parseTicketAttachment({ name: 'big.png', mime: 'image/png', dataBase64: big }), /too large/);
});

test('refunds: partial approval, ledger credit and over-refund prevention', async () => {
  await setup();
  const { createRefundRequest, processRefundRequest, RefundError } = await import('../src/lib/refunds');
  const role = await prisma.role.upsert({ where: { key: 'CUSTOMER' }, create: { key: 'CUSTOMER', name: 'Customer', isStaff: false }, update: {} });
  const user = await prisma.user.create({ data: { name: 'Refund Test', email: `${RUN}-refund@example.test`, passwordHash: 'x', roleId: role.id, status: 'ACTIVE' } });
  const order = await prisma.order.create({ data: { orderNumber: `${RUN}-ORD`, userId: user.id, status: 'ACTIVE', currency: 'USD', subtotal: '20.00', total: '20.00', baseSubtotalUsd: '20.00', baseTotalUsd: '20.00', exchangeRate: '1' } });
  try {
    const request = await createRefundRequest({ userId: user.id, orderId: order.id, reason: 'Server not as described' });
    assert.equal(request.amountUsd, 20);
    await assert.rejects(() => createRefundRequest({ userId: user.id, orderId: order.id, reason: 'Duplicate request attempt' }), /already has a refund request/);
    await assert.rejects(() => processRefundRequest({ refundId: request.id, action: 'approve', adminId: user.id, amountUsd: 25 }), RefundError);
    const partial = await processRefundRequest({ refundId: request.id, action: 'approve', adminId: user.id, adminEmail: 'admin@example.test', amountUsd: 7.5, adminNote: 'Partial goodwill refund' });
    assert.equal(partial.approvedUsd, 7.5);
    assert.equal(partial.full, false);
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(wallet.balanceMinor, 750n);
    const afterPartial = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.equal(afterPartial.status, 'ACTIVE');
    await assert.rejects(() => processRefundRequest({ refundId: request.id, action: 'approve', adminId: user.id, amountUsd: 1 }), /already APPROVED/i);
    try {
      const request2 = await createRefundRequest({ userId: user.id, orderId: order.id, reason: 'Remaining refund request', amountUsd: 12.5 });
      const rest = await processRefundRequest({ refundId: request2.id, action: 'approve', adminId: user.id, amountUsd: 12.5 });
      assert.equal(rest.full, true);
      const finalWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
      assert.equal(finalWallet.balanceMinor, 2000n);
      const finalOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      assert.equal(finalOrder.status, 'REFUNDED');
    } catch (error) {
      throw error;
    }
  } finally {
    await prisma.walletTransaction.deleteMany({ where: { userId: user.id } }).catch(() => null);
    await prisma.ledgerTransaction.deleteMany({ where: { reference: { contains: order.id } } }).catch(() => null);
    await prisma.refundRequest.deleteMany({ where: { orderId: order.id } }).catch(() => null);
    await prisma.order.deleteMany({ where: { id: order.id } }).catch(() => null);
    await prisma.wallet.deleteMany({ where: { userId: user.id } }).catch(() => null);
    await prisma.auditLog.deleteMany({ where: { userId: user.id } }).catch(() => null);
    await prisma.user.deleteMany({ where: { id: user.id } }).catch(() => null);
  }
});

test('admin invitations: hashed single-use token, password policy and accepted account', async () => {
  await enableMockEmail();
  const { createAdminInvite, acceptAdminInvite, AdminTeamError } = await import('../src/lib/admin-team');
  const inviterRole = await prisma.role.upsert({ where: { key: 'SUPER_ADMIN' }, create: { key: 'SUPER_ADMIN', name: 'Super Admin', isStaff: true }, update: { isStaff: true } });
  await prisma.role.upsert({ where: { key: 'ADMIN' }, create: { key: 'ADMIN', name: 'Administrator', isStaff: true }, update: { isStaff: true } });
  const inviter = await prisma.user.create({ data: { name: 'Inviting Admin', email: `${RUN}-inviter@example.test`, passwordHash: 'x', roleId: inviterRole.id, status: 'ACTIVE' } });
  const email = `${RUN}-newadmin@example.test`;
  let inviteId = '';
  let invitedUserId = '';
  try {
    await assert.rejects(() => createAdminInvite({ email, name: 'New Admin', roleKey: 'CUSTOMER', invitedById: inviter.id, inviterName: inviter.name, appUrl: 'http://localhost:3000' }), /staff role/);
    const invite = await createAdminInvite({ email, name: 'New Admin', roleKey: 'ADMIN', invitedById: inviter.id, inviterName: inviter.name, appUrl: 'http://localhost:3000' });
    inviteId = invite.id;
    assert.equal(invite.delivered, true, 'mock provider must accept the invite email');
    const token = inviteTokenFromLatestEmail();
    assert.equal(JSON.stringify(invite).includes(token), false, 'the invite result must not include the token or link');
    const stored = await prisma.adminInvite.findUniqueOrThrow({ where: { id: invite.id } });
    assert.notEqual(stored.tokenHash, token);
    await assert.rejects(() => acceptAdminInvite({ token: token!, password: 'weak' }), AdminTeamError);
    const accepted = await acceptAdminInvite({ token: token!, password: 'StrongAdminPass1', ip: '127.0.0.1' });
    invitedUserId = accepted.id;
    assert.equal(accepted.roleKey, 'ADMIN');
    const created = await prisma.user.findUniqueOrThrow({ where: { id: accepted.id } });
    assert.equal(created.status, 'ACTIVE');
    assert.match(created.passwordHash, /^\$argon2id\$/);
    await assert.rejects(() => acceptAdminInvite({ token: token!, password: 'StrongAdminPass1' }), /already used or revoked/);
    await assert.rejects(() => createAdminInvite({ email, name: 'Duplicate', roleKey: 'ADMIN', invitedById: inviter.id, inviterName: inviter.name, appUrl: 'http://localhost:3000' }), /already exists/);
  } finally {
    if (invitedUserId) await prisma.session.deleteMany({ where: { userId: invitedUserId } }).catch(() => null);
    await prisma.adminInvite.deleteMany({ where: { email } }).catch(() => null);
    await prisma.auditLog.deleteMany({ where: { userId: { in: [inviter.id, ...(invitedUserId ? [invitedUserId] : [])] } } }).catch(() => null);
    if (invitedUserId) await prisma.user.deleteMany({ where: { id: invitedUserId } }).catch(() => null);
    await prisma.user.deleteMany({ where: { id: inviter.id } }).catch(() => null);
    emailLib.__setEmailCaptureForTests(null);
    globalThis.fetch = originalFetch;
  }
});
