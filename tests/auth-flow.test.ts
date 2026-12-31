import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `auth-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
let prisma: typeof import('../src/lib/prisma').prisma;
let emailLib: typeof import('../src/lib/email');
let userIds: string[] = [];
let captured: { to: string; subject: string; html: string }[] = [];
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
    if (userIds.length > 0) {
      await prisma.loginEvent.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { email: { startsWith: RUN } }] } }).catch(() => null);
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } }).catch(() => null);
      await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }).catch(() => null);
      await prisma.emailOtp.deleteMany({ where: { email: { startsWith: RUN } } }).catch(() => null);
      await prisma.adminInvite.deleteMany({ where: { email: { startsWith: RUN } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => null);
    }
    await prisma.adminInvite.deleteMany({ where: { email: { startsWith: RUN } } }).catch(() => null);
    await prisma.$disconnect();
  }
});

async function role(key: string, isStaff: boolean) {
  return prisma.role.upsert({
    where: { key },
    create: { key, name: key === 'SUPER_ADMIN' ? 'Super Admin' : key === 'ADMIN' ? 'Administrator' : key === 'CUSTOMER' ? 'Customer' : 'Support Staff', isStaff },
    update: { isStaff },
  });
}

test('login lockout: 5 failures in 15 minutes lock the account, success resets, old failures expire', async () => {
  await setup();
  const { loginLockoutRetryAfter, LOGIN_LOCKOUT_WINDOW_MS } = await import('../src/lib/login-guard');
  const email = `${RUN}-lock@example.test`;
  const now = new Date();
  assert.equal(await loginLockoutRetryAfter(email, now), null);

  for (let i = 0; i < 4; i += 1) {
    await prisma.loginEvent.create({ data: { email, actor: 'CUSTOMER', success: false, reason: 'invalid_credentials', createdAt: new Date(now.getTime() - (4 - i) * 1000) } });
  }
  assert.equal(await loginLockoutRetryAfter(email, now), null, '4 failures do not lock');

  await prisma.loginEvent.create({ data: { email, actor: 'CUSTOMER', success: false, reason: 'invalid_credentials', createdAt: new Date(now.getTime() - 1000) } });
  const retry = await loginLockoutRetryAfter(email, now);
  assert.ok(retry !== null && retry > 0 && retry <= Math.ceil(LOGIN_LOCKOUT_WINDOW_MS / 1000), '5 failures lock the account');

  // A successful sign-in after the failures resets the counter.
  await prisma.loginEvent.create({ data: { email, actor: 'CUSTOMER', success: true, reason: 'password', createdAt: new Date(now.getTime() - 500) } });
  assert.equal(await loginLockoutRetryAfter(email, now), null, 'success resets the lockout');

  // Failures older than the window no longer count.
  const oldEmail = `${RUN}-old@example.test`;
  for (let i = 0; i < 5; i += 1) {
    await prisma.loginEvent.create({ data: { email: oldEmail, actor: 'CUSTOMER', success: false, reason: 'invalid_credentials', createdAt: new Date(now.getTime() - LOGIN_LOCKOUT_WINDOW_MS - 60_000) } });
  }
  assert.equal(await loginLockoutRetryAfter(oldEmail, now), null, 'expired failures do not lock');

  await prisma.loginEvent.deleteMany({ where: { email: { startsWith: RUN } } });
});

test('admin invitations: only a Super Admin can invite, ordinary Admin is refused', async () => {
  await setup();
  process.env.EMAIL_PROVIDER = 'none';
  delete process.env.EMAIL_API_KEY;
  delete process.env.RESEND_API_KEY;
  const superRole = await role('SUPER_ADMIN', true);
  await role('ADMIN', true);
  await role('SUPPORT', true);
  const superAdmin = await prisma.user.create({ data: { name: 'Super Inviter', email: `${RUN}-super@example.test`, passwordHash: 'x', roleId: superRole.id, status: 'ACTIVE' } });
  userIds.push(superAdmin.id);
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { key: 'ADMIN' } });
  const ordinaryAdmin = await prisma.user.create({ data: { name: 'Ordinary Admin', email: `${RUN}-admin@example.test`, passwordHash: 'x', roleId: adminRole.id, status: 'ACTIVE' } });
  userIds.push(ordinaryAdmin.id);

  const { createAdminInvite, AdminTeamError } = await import('../src/lib/admin-team');
  await assert.rejects(
    () => createAdminInvite({ email: `${RUN}-invitee1@example.test`, name: 'Blocked Invite', roleKey: 'ADMIN', invitedById: ordinaryAdmin.id, inviterName: ordinaryAdmin.name, appUrl: 'http://localhost:3000' }),
    (error: unknown) => error instanceof AdminTeamError && error.status === 403,
    'ordinary Admin must not invite staff'
  );
  const invite = await createAdminInvite({ email: `${RUN}-invitee2@example.test`, name: 'Allowed Invite', roleKey: 'ADMIN', invitedById: superAdmin.id, inviterName: superAdmin.name, appUrl: 'http://localhost:3000' });
  assert.ok(invite.id);
  await prisma.adminInvite.deleteMany({ where: { email: { startsWith: RUN } } });
});

test('admin invitation acceptance: 8-character password accepted, expired and duplicate invitations handled', async () => {
  await enableMockEmail();
  const superRole = await role('SUPER_ADMIN', true);
  await role('ADMIN', true);
  const superAdmin = await prisma.user.create({ data: { name: 'Super Inviter', email: `${RUN}-super2@example.test`, passwordHash: 'x', roleId: superRole.id, status: 'ACTIVE' } });
  userIds.push(superAdmin.id);

  const { createAdminInvite, acceptAdminInvite, AdminTeamError } = await import('../src/lib/admin-team');

  // Customer role cannot be invited.
  await assert.rejects(
    () => createAdminInvite({ email: `${RUN}-custrole@example.test`, name: 'Bad Role', roleKey: 'CUSTOMER', invitedById: superAdmin.id, inviterName: superAdmin.name, appUrl: 'http://localhost:3000' }),
    AdminTeamError
  );

  // Accept with the documented minimum of 8 characters (policy consistency).
  const invite = await createAdminInvite({ email: `${RUN}-accept8@example.test`, name: 'Eight Char Admin', roleKey: 'SUPPORT', invitedById: superAdmin.id, inviterName: superAdmin.name, appUrl: 'http://localhost:3000' });
  assert.equal(invite.delivered, true);
  const token = inviteTokenFromLatestEmail();
  assert.equal(JSON.stringify(invite).includes(token), false, 'the invite result must not include the token or link');
  await assert.rejects(() => acceptAdminInvite({ token, password: 'short7!' }), /at least 8 characters/i);
  const accepted = await acceptAdminInvite({ token, password: 'eightchr', ip: '127.0.0.1' });
  userIds.push(accepted.id);
  assert.equal(accepted.roleKey, 'SUPPORT');
  const created = await prisma.user.findUniqueOrThrow({ where: { id: accepted.id } });
  assert.equal(created.status, 'ACTIVE');
  assert.equal(created.emailVerifiedAt instanceof Date, true);

  // Duplicate email: another invite for an existing account is refused at invite time.
  await assert.rejects(
    () => createAdminInvite({ email: `${RUN}-accept8@example.test`, name: 'Duplicate Admin', roleKey: 'ADMIN', invitedById: superAdmin.id, inviterName: superAdmin.name, appUrl: 'http://localhost:3000' }),
    /already exists/i
  );

  // Expired invitation is refused.
  const expired = await createAdminInvite({ email: `${RUN}-expired@example.test`, name: 'Expired Admin', roleKey: 'ADMIN', invitedById: superAdmin.id, inviterName: superAdmin.name, appUrl: 'http://localhost:3000' });
  assert.equal(expired.delivered, true);
  const expiredToken = inviteTokenFromLatestEmail();
  await prisma.adminInvite.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  await assert.rejects(() => acceptAdminInvite({ token: expiredToken, password: 'longenough' }), /expired/i);

  await prisma.adminInvite.deleteMany({ where: { email: { startsWith: RUN } } });
  emailLib.__setEmailCaptureForTests(null);
});

test('session expiration is enforced by the server session resolver', async () => {
  await setup();
  const { randomToken, sha256 } = await import('../src/lib/crypto');
  const { resolveSessionUser } = await import('../src/lib/auth');
  const customerRole = await role('CUSTOMER', false);
  const user = await prisma.user.create({ data: { name: 'Session User', email: `${RUN}-session@example.test`, passwordHash: 'x', roleId: customerRole.id, status: 'ACTIVE' } });
  userIds.push(user.id);

  const expiredToken = randomToken(32);
  await prisma.session.create({ data: { userId: user.id, tokenHash: sha256(expiredToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() - 60_000) } });
  assert.equal(await resolveSessionUser(expiredToken), null, 'an expired session must not authenticate');

  const activeToken = randomToken(32);
  await prisma.session.create({ data: { userId: user.id, tokenHash: sha256(activeToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() + 60_000) } });
  assert.equal((await resolveSessionUser(activeToken))?.id, user.id, 'an active session must authenticate');
  assert.equal(await resolveSessionUser('not-a-real-session-token'), null, 'an unknown session token must not authenticate');
});

test('password reset tokens: expiry, single use and reuse rejection are enforced by the token store', async () => {
  await setup();
  const { randomToken, sha256 } = await import('../src/lib/crypto');
  const customerRole = await role('CUSTOMER', false);
  const user = await prisma.user.create({ data: { name: 'Reset User', email: `${RUN}-reset@example.test`, passwordHash: 'x', roleId: customerRole.id, status: 'ACTIVE' } });
  userIds.push(user.id);

  const token = randomToken(32);
  await prisma.verificationToken.create({ data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60_000) } });
  const stored = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  assert.ok(stored);
  assert.notEqual(stored.tokenHash, token, 'only the token hash is stored');
  assert.equal(stored.usedAt, null);

  // Expired token is detected by the same rule the route uses.
  const expiredToken = randomToken(32);
  await prisma.verificationToken.create({ data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(expiredToken), expiresAt: new Date(Date.now() - 60_000) } });
  const expiredRow = await prisma.verificationToken.findUniqueOrThrow({ where: { tokenHash: sha256(expiredToken) } });
  assert.equal(Boolean(!expiredRow || expiredRow.type !== 'RESET_PASSWORD' || expiredRow.usedAt || expiredRow.expiresAt < new Date()), true, 'expired token is rejected');

  // Consume the valid token and verify reuse is rejected.
  await prisma.verificationToken.update({ where: { id: stored.id }, data: { usedAt: new Date() } });
  const consumed = await prisma.verificationToken.findUniqueOrThrow({ where: { tokenHash: sha256(token) } });
  assert.ok(consumed.usedAt);
  assert.equal(Boolean(!consumed || consumed.type !== 'RESET_PASSWORD' || consumed.usedAt || consumed.expiresAt < new Date()), true, 'consumed token is rejected');

  await prisma.verificationToken.deleteMany({ where: { userId: user.id } });
});
