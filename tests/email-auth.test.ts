import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `mail-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

let prisma: typeof import('../src/lib/prisma').prisma;
let emailLib: typeof import('../src/lib/email');
let resilience: typeof import('../src/lib/resilience');

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
  if (!emailLib) emailLib = await import('../src/lib/email');
  if (!resilience) resilience = await import('../src/lib/resilience');
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.EMAIL_API_KEY = 're_test_secret_key_1234567890';
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_FROM = 'Swappy Hosting <noreply@verified.test>';
  process.env.EMAIL_API_BASE_URL = 'https://mock.resend.test';
  process.env.EMAIL_RETRY_BASE_MS = '1';
  process.env.EMAIL_MAX_ATTEMPTS = '3';
  process.env.EMAIL_TIMEOUT_MS = '2000';
  process.env.OTP_PEPPER = 'test-otp-pepper-value';
  process.env.APP_URL = 'https://swappy.test';
  delete (process.env as Record<string, string | undefined>).NODE_ENV;
  resilience.resetBreakers();
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

after(async () => {
  globalThis.fetch = originalFetch;
  emailLib?.__setEmailCaptureForTests(null);
  process.env = { ...originalEnv };
  resilience?.resetBreakers();
  if (prisma) {
    await prisma.emailOtp.deleteMany({ where: { email: { startsWith: RUN } } }).catch(() => null);
    await prisma.$disconnect();
  }
});

test('email config: reads EMAIL_PROVIDER/EMAIL_API_KEY/EMAIL_FROM and flags sandbox sender', async () => {
  await setup();
  const config = emailLib.getEmailConfig();
  assert.equal(config.provider, 'resend');
  assert.equal(config.configured, true);
  assert.equal(config.fromAddress, 'noreply@verified.test');
  assert.equal(config.fromDomain, 'verified.test');
  assert.equal(config.sandboxSender, false);
  assert.equal(JSON.stringify(emailLib.emailSenderSummary()).includes('re_test_secret'), false);

  process.env.EMAIL_FROM = 'Swappy <onboarding@resend.dev>';
  assert.equal(emailLib.getEmailConfig().sandboxSender, true);

  process.env.EMAIL_PROVIDER = 'none';
  assert.equal(emailLib.emailConfigured(), false);
  assert.equal((await emailLib.sendEmail({ to: 'x@example.test', subject: 'x', html: 'x' })).failureType, 'not_configured');
  await setup();
});

test('Resend client: reports delivered only on a message id, classifies errors and retries temporary failures', async () => {
  await setup();
  const calls: { url: string; init?: RequestInit }[] = [];

  // Success requires a Resend message id.
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return jsonResponse({ id: 'email_12345' });
  }) as typeof fetch;
  const ok = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello', text: 'Hello', idempotencyKey: 'welcome:1' });
  assert.equal(ok.delivered, true);
  assert.equal(ok.id, 'email_12345');
  assert.equal(calls[0].url, 'https://mock.resend.test/emails');
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer re_test_secret_key_1234567890');
  assert.equal(headers['Idempotency-Key'], 'welcome:1');
  const payload = JSON.parse(String(calls[0].init?.body));
  assert.equal(payload.from, 'Swappy Hosting <noreply@verified.test>');

  // 2xx without a message id is not confirmed delivery.
  await setup();
  globalThis.fetch = (async () => jsonResponse({ ok: true })) as typeof fetch;
  const noId = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(noId.delivered, false);
  assert.equal(noId.failureType, 'invalid_response');

  // 401 invalid key: no retry, safe message, secret never leaked.
  await setup();
  let attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    return jsonResponse({ statusCode: 401, name: 'validation_error', message: 'API key is invalid' }, 401);
  }) as typeof fetch;
  const badKey = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(badKey.delivered, false);
  assert.equal(badKey.failureType, 'invalid_api_key');
  assert.equal(attempts, 1);
  assert.match(badKey.error ?? '', /EMAIL_API_KEY/);
  assert.equal(JSON.stringify(badKey).includes('re_test_secret_key_1234567890'), false);

  // 422 sender rejected: exact provider message, no retry.
  await setup();
  attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    return jsonResponse({ statusCode: 422, name: 'validation_error', message: 'The from address is not verified' }, 422);
  }) as typeof fetch;
  const sender = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(sender.failureType, 'invalid_sender');
  assert.equal(sender.httpStatus, 422);
  assert.equal(sender.providerMessage, 'The from address is not verified');
  assert.equal(attempts, 1);

  // 429 then 503 then success: temporary failures are retried.
  await setup();
  attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    if (attempts === 1) return jsonResponse({ message: 'Too many requests' }, 429, { 'Retry-After': '0' });
    if (attempts === 2) return jsonResponse({ message: 'Service unavailable' }, 503);
    return jsonResponse({ id: 'email_retry_ok' });
  }) as typeof fetch;
  const retried = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(retried.delivered, true);
  assert.equal(retried.id, 'email_retry_ok');
  assert.equal(attempts, 3);

  // Exhausted retries return provider_unavailable and open the circuit after repeated failures.
  await setup();
  attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    return jsonResponse({ message: 'Service unavailable' }, 503);
  }) as typeof fetch;
  const unavailable = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(unavailable.delivered, false);
  assert.equal(unavailable.failureType, 'provider_unavailable');
  assert.equal(attempts, 3);

  // Network error is classified and retried.
  await setup();
  attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    if (attempts < 2) throw new TypeError('fetch failed');
    return jsonResponse({ id: 'email_network_ok' });
  }) as typeof fetch;
  const network = await emailLib.sendEmail({ to: 'person@example.test', subject: 'Hello', html: 'Hello' });
  assert.equal(network.delivered, true);
  assert.equal(attempts, 2);

  globalThis.fetch = originalFetch;
  await setup();
});

test('branded templates: all required messages are responsive, escaped and use correct links', async () => {
  await setup();
  const templates = await import('../src/lib/email-templates');
  const evil = '<script>alert(1)</script>';
  const messages = [
    templates.otpEmail({ code: '654321', purpose: 'REGISTER', expiresInSeconds: 300 }),
    templates.otpEmail({ code: '654321', purpose: 'LOGIN', expiresInSeconds: 300 }),
    templates.welcomeEmail(evil),
    templates.passwordResetEmail('https://swappy.test/reset-password?token=abc'),
    templates.adminInviteEmail({ name: evil, inviterName: 'Admin', roleName: 'Administrator', link: 'https://swappy.test/staff-invite?token=xyz' }),
    templates.orderConfirmationEmail({ name: evil, orderNumber: 'ORD-1', total: '₹499.00', product: 'VPS <b>Pro</b>' }),
    templates.paymentConfirmationEmail({ name: 'Aarav', orderNumber: 'ORD-1', amount: '₹499.00', method: 'FamGateway' }),
    templates.vpsRdpProvisionedEmail({ name: 'Aarav', serviceName: 'Windows RDP', ipAddress: '203.0.113.10', link: 'dashboard/services/123' }),
    templates.renewalReminderEmail({ name: 'Aarav', serviceName: 'Linux VPS', dueDate: '1 Jan 2027', amount: '$5.00' }),
    templates.walletEmail({ name: 'Aarav', direction: 'credit', amount: '$10.00', description: 'Wallet top-up', balance: '$15.00' }),
    templates.withdrawalUpdateEmail({ name: 'Aarav', amount: '$5.00', status: 'PAID', method: 'upi' }),
    templates.refundEmail({ name: 'Aarav', orderNumber: 'ORD-1', amount: '$5.00' }),
    templates.refundRejectedEmail({ name: 'Aarav', orderNumber: 'ORD-1', reason: 'Outside refund window' }),
    templates.ticketReplyEmail({ name: 'Aarav', ticketNumber: 'TKT-1', subject: evil, actorName: 'Support', preview: 'We are checking this now.' }),
    templates.testEmail(),
  ];
  for (const message of messages) {
    assert.match(message.html, /<!doctype html>/i);
    assert.match(message.html, /name="viewport"/);
    assert.match(message.html, /prefers-color-scheme: dark/);
    assert.match(message.html, /Swappy/);
    assert.doesNotMatch(message.html, /<script>alert/);
    assert.ok(message.text.length > 20);
    assert.ok(message.subject.length > 3);
  }
  const otp = messages[0];
  assert.match(otp.subject, /Swappy/i);
  assert.match(otp.html, /654321/);
  const provisioned = templates.vpsRdpProvisionedEmail({ name: 'Aarav', serviceName: 'Windows RDP', ipAddress: '203.0.113.10', link: '/dashboard/services/123' });
  assert.match(provisioned.html, /https:\/\/swappy\.test\/dashboard\/services\/123/);
  assert.doesNotMatch(provisioned.html, /swappy\.test\/\/dashboard/);
  const withoutLeadingSlash = templates.serviceActivatedEmail({ name: 'Aarav', serviceName: 'Linux VPS', link: 'dashboard/services/9' });
  assert.match(withoutLeadingSlash.html, /https:\/\/swappy\.test\/dashboard\/services\/9/);
});

test('OTP delivery failure: no usable code, no cooldown, Retry succeeds and code is single-use', async () => {
  await setup();
  const otp = await import('../src/lib/otp');
  const email = `${RUN}-delivery@example.test`;

  // Provider rejects the sender: delivery is not confirmed.
  globalThis.fetch = (async () => jsonResponse({ message: 'The from address is not verified' }, 422)) as typeof fetch;
  const failed = await otp.createOtpChallenge({ email, purpose: 'REGISTER', ip: '127.0.0.1' });
  assert.equal(failed.sent, false);
  assert.equal(failed.cooldown, false);
  assert.equal(/\b\d{6}\b/.test(JSON.stringify(failed)), false, 'a failed send must not include a code');
  assert.ok(failed.providerError);
  const afterFailure = await prisma.emailOtp.findMany({ where: { email, purpose: 'REGISTER' } });
  assert.equal(afterFailure.length, 1);
  assert.notEqual(afterFailure[0].consumedAt, null, 'failed delivery must invalidate the challenge');

  // Immediate retry works (no cooldown from the failed attempt) and uses the Resend API.
  const payloads: { to: string[]; subject: string; html: string; from: string }[] = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body));
    payloads.push(payload);
    return jsonResponse({ id: 'email_otp_ok' });
  }) as typeof fetch;
  const captured: { to: string; subject: string; html: string; text?: string }[] = [];
  emailLib.__setEmailCaptureForTests((mail) => captured.push(mail));
  let second: Awaited<ReturnType<typeof otp.createOtpChallenge>>;
  try {
    second = await otp.createOtpChallenge({ email, purpose: 'REGISTER', ip: '127.0.0.1' });
  } finally {
    emailLib.__setEmailCaptureForTests(null);
  }
  assert.equal(second.sent, true);
  assert.equal(second.cooldown, false);
  assert.equal(second.retryAfterSeconds, otp.otpConfig().resendCooldownSeconds);
  assert.equal(/\b\d{6}\b/.test(JSON.stringify(second)), false, 'the API result must never include the code');
  assert.equal(JSON.stringify(failed).includes('The from address is not verified'), false, 'raw provider text must not be returned to callers');
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].from, 'Swappy Hosting <noreply@verified.test>');
  assert.deepEqual(payloads[0].to, [email]);
  assert.equal(captured.length, 1, 'test capture must see the sent email');
  assert.equal(captured[0].to, email);
  const codeMatch = captured[0].html.match(/>(\d{6})</);
  assert.ok(codeMatch?.[1], 'OTP email must contain the six-digit code');
  const code = codeMatch[1];

  const wrong = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code: code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.ok, false);
  const valid = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code });
  assert.equal(valid.ok, true);
  const replay = await otp.verifyOtpChallenge({ email, purpose: 'REGISTER', code });
  assert.equal(replay.ok, false, 'OTP must be single-use');

  globalThis.fetch = originalFetch;
  await setup();
});

test('console email provider is refused in production so codes are never logged', async () => {
  await setup();
  const saved = process.env.NODE_ENV;
  const originalLog = console.log;
  const logged: string[] = [];
  (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  process.env.EMAIL_PROVIDER = 'console';
  const config = emailLib.getEmailConfig();
  assert.equal(config.provider, 'none', 'console provider must not be active in production');
  assert.equal(config.configured, false);
  assert.match(config.reason ?? '', /not allowed in production/i);
  console.log = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
  try {
    const result = await emailLib.sendEmail({ to: 'x@example.test', subject: 'Code', html: '<p>123456</p>' });
    assert.equal(result.delivered, false);
    assert.equal(result.failureType, 'not_configured');
    assert.equal(logged.join('\n').includes('123456'), false, 'OTP code must never be written to logs');
  } finally {
    console.log = originalLog;
    (process.env as Record<string, string | undefined>).NODE_ENV = saved;
    await setup();
  }
});

test('OTP pepper: production refuses to hash without OTP_PEPPER or ENCRYPTION_KEY', async () => {
  await setup();
  const otp = await import('../src/lib/otp');
  const saved = { node: process.env.NODE_ENV, pepper: process.env.OTP_PEPPER, enc: process.env.ENCRYPTION_KEY };
  (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  delete process.env.OTP_PEPPER;
  delete process.env.ENCRYPTION_KEY;
  try {
    assert.throws(() => otp.hashOtp('a@example.test', 'REGISTER', '123456'), /temporarily unavailable/i);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = saved.node;
    if (saved.pepper === undefined) delete process.env.OTP_PEPPER;
    else process.env.OTP_PEPPER = saved.pepper;
    if (saved.enc === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = saved.enc;
  }
  await setup();
});
