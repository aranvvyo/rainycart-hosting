import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `route-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
let prisma: typeof import('../src/lib/prisma').prisma | undefined;
const emails: string[] = [];

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
}

after(async () => {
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

test('password reset sets a new password but never verifies email or activates a pending account', async () => {
  await setup();
  process.env.APP_URL = 'http://localhost:3000';
  const role = await prisma!.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
  const email = `${RUN}-reset@example.test`;
  emails.push(email);
  const user = await prisma!.user.create({
    data: { name: 'Pending Reset', email, passwordHash: 'x', roleId: role.id, status: 'PENDING', emailVerifiedAt: null },
  });
  const token = crypto.randomBytes(24).toString('hex');
  const { sha256 } = await import('../src/lib/crypto');
  const verification = await prisma!.verificationToken.create({
    data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) },
  });

  const route = await import('../src/app/api/auth/[...action]/route');
  const response = await route.POST(post('reset-password', { token, password: 'BrandNewPass!8' }), {
    params: Promise.resolve({ action: ['reset-password'] }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(JSON.stringify(body).includes('BrandNewPass'), false, 'password must not be echoed');

  const fresh = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
  const { verifyPassword } = await import('../src/lib/password-hash');
  assert.equal(await verifyPassword('BrandNewPass!8', fresh.passwordHash), true, 'new password must be stored');
  assert.equal(fresh.emailVerifiedAt, null, 'reset must not mark the email as verified');
  assert.equal(fresh.status, 'PENDING', 'reset must not activate a pending account');
  const used = await prisma!.verificationToken.findUniqueOrThrow({ where: { id: verification.id } });
  assert.ok(used.usedAt, 'reset token must be single use');
});

test('password reset token cannot be used twice, including two concurrent requests', async () => {
  await setup();
  process.env.APP_URL = 'http://localhost:3000';
  const role = await prisma!.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
  const email = `${RUN}-reset-race@example.test`;
  emails.push(email);
  const user = await prisma!.user.create({
    data: { name: 'Reset Race', email, passwordHash: 'x', roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  const token = crypto.randomBytes(24).toString('hex');
  const { sha256 } = await import('../src/lib/crypto');
  await prisma!.verificationToken.create({
    data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) },
  });

  const route = await import('../src/app/api/auth/[...action]/route');
  const context = { params: Promise.resolve({ action: ['reset-password'] }) };
  const send = (password: string) => route.POST(post('reset-password', { token, password }), context);
  const responses = await Promise.all([send('FirstWinner!8'), send('SecondWinner!8')]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 400], 'exactly one request may use the reset token');
  const fresh = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
  const { verifyPassword } = await import('../src/lib/password-hash');
  const firstWon = await verifyPassword('FirstWinner!8', fresh.passwordHash);
  const secondWon = await verifyPassword('SecondWinner!8', fresh.passwordHash);
  assert.equal(firstWon !== secondWon, true, 'only the winning request may set the password');
});

test('email verification link token cannot be used twice, including two concurrent requests', async () => {
  await setup();
  const role = await prisma!.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
  const email = `${RUN}-verify-race@example.test`;
  emails.push(email);
  const user = await prisma!.user.create({
    data: { name: 'Verify Race', email, passwordHash: 'x', roleId: role.id, status: 'PENDING', emailVerifiedAt: null },
  });
  const token = crypto.randomBytes(24).toString('hex');
  const { sha256 } = await import('../src/lib/crypto');
  await prisma!.verificationToken.create({
    data: { userId: user.id, type: 'EMAIL_VERIFY', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) },
  });

  const route = await import('../src/app/api/auth/[...action]/route');
  const context = { params: Promise.resolve({ action: ['verify-email'] }) };
  const responses = await Promise.all([
    route.POST(post('verify-email', { token }), context),
    route.POST(post('verify-email', { token }), context),
  ]);
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 400], 'exactly one request may use the verification token');
  const fresh = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(fresh.status, 'ACTIVE');
  assert.ok(fresh.emailVerifiedAt);
});
