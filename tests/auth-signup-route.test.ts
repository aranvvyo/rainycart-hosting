import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `enum-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
let prisma: typeof import('../src/lib/prisma').prisma | undefined;
const emails: string[] = [];

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
}

after(async () => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
  if (prisma) {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } }).catch(() => []);
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      await prisma.wallet.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.session.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.emailOtp.deleteMany({ where: { email: { in: emails } } }).catch(() => null);
      await prisma.loginEvent.deleteMany({ where: { email: { in: emails } } }).catch(() => null);
      await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.referral.deleteMany({ where: { referredUserId: { in: ids } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => null);
    }
    await prisma.$disconnect();
  }
});

function post(action: string, body: unknown) {
  const url = 'http://localhost:3000/api/auth/' + action;
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', host: 'localhost:3000' },
    body: JSON.stringify(body),
  });
}

test('signup returns the same response shape for a new and an existing email', async () => {
  await setup();
  process.env.APP_URL = 'http://localhost:3000';
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.EMAIL_API_KEY = 're_test_secret_key_1234567890';
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_FROM = 'Swappy Hosting <noreply@verified.test>';
  process.env.EMAIL_API_BASE_URL = 'https://mock.resend.test';
  process.env.EMAIL_RETRY_BASE_MS = '1';
  process.env.OTP_PEPPER = 'test-otp-pepper-value';
  delete process.env.SIGNUP_EMAIL_VERIFICATION_ENABLED;
  globalThis.fetch = (async () => new Response(JSON.stringify({ id: 'email_otp_ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;

  const email = `${RUN}-enum@example.test`;
  emails.push(email);
  const route = await import('../src/app/api/auth/[...action]/route');
  const context = { params: Promise.resolve({ action: ['register'] }) };

  const first = await route.POST(post('register', { name: 'First New', email, password: 'Password!8' }), context);
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.data.otpRequired, true);
  assert.equal(firstBody.data.sent, true);
  assert.equal('devOtp' in firstBody.data, false, 'production-style provider must not return the code');

  const second = await route.POST(post('register', { name: 'Second Try', email, password: 'Different!8' }), context);
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.ok, true);
  assert.deepEqual(secondBody.data, firstBody.data, 'existing email must give the same response as a new email');
  await prisma!.user.deleteMany({ where: { email } }).catch(() => null);
});
