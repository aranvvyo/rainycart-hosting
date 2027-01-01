import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const RUN = `emailchange-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

let prisma: typeof import('../src/lib/prisma').prisma;
let emailLib: typeof import('../src/lib/email');
let emailChange: typeof import('../src/lib/email-change');
let captured: { to: string; subject: string; html: string; text?: string }[] = [];
const emails: string[] = [];

async function setup() {
  if (!prisma) prisma = (await import('../src/lib/prisma')).prisma;
  if (!emailLib) emailLib = await import('../src/lib/email');
  if (!emailChange) emailChange = await import('../src/lib/email-change');
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.EMAIL_API_KEY = 're_test_secret_key_1234567890';
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_FROM = 'Swappy Hosting <noreply@verified.test>';
  process.env.EMAIL_API_BASE_URL = 'https://mock.resend.test';
  process.env.EMAIL_RETRY_BASE_MS = '1';
  process.env.EMAIL_MAX_ATTEMPTS = '2';
  process.env.EMAIL_TIMEOUT_MS = '2000';
  process.env.OTP_PEPPER = 'test-otp-pepper-value';
  process.env.APP_URL = 'https://swappy.test';
  delete process.env.OTP_RESEND_COOLDOWN;
  delete (process.env as Record<string, string | undefined>).NODE_ENV;
  captured = [];
  emailLib.__setEmailCaptureForTests((mail) => captured.push(mail));
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ id: 'email_test_ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
}

after(async () => {
  globalThis.fetch = originalFetch;
  emailLib?.__setEmailCaptureForTests(null);
  process.env = { ...originalEnv };
  if (prisma) {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } }).catch(() => []);
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.emailOtp.deleteMany({ where: { email: { in: emails } } }).catch(() => null);
      await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => null);
    }
    await prisma.$disconnect();
  }
});

function extractCode(mail: { text?: string; html: string } | undefined): string {
  assert.ok(mail, 'a code email must have been sent');
  const match = (mail.text ?? '').match(/\b(\d{6})\b/) ?? mail.html.match(/>(\d{6})</);
  assert.ok(match?.[1], 'email must contain a 6-digit code');
  return match[1];
}

async function makeUser(suffix: string, password = 'OldPass!8') {
  const role = await prisma.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
  const { hashPassword } = await import('../src/lib/password-hash');
  const email = `${RUN}-${suffix}@example.test`;
  emails.push(email);
  const user = await prisma.user.create({
    data: { name: `Change ${suffix}`, email, passwordHash: await hashPassword(password), roleId: role.id, status: 'ACTIVE', emailVerifiedAt: new Date() },
  });
  return { id: user.id, email: user.email, name: user.name };
}

test('email change: code goes to the new address, old address is notified, wrong and reused codes are rejected', async () => {
  await setup();
  const user = await makeUser('flow');
  const newEmail = `${RUN}-flow-new@example.test`;
  emails.push(newEmail);

  const { sha256 } = await import('../src/lib/crypto');
  const currentHash = sha256('current-session-token');
  const otherHash = sha256('other-session-token');
  await prisma.session.createMany({
    data: [
      { userId: user.id, tokenHash: currentHash, csrfToken: 'c1', expiresAt: new Date(Date.now() + 3600_000) },
      { userId: user.id, tokenHash: otherHash, csrfToken: 'c2', expiresAt: new Date(Date.now() + 3600_000) },
    ],
  });

  const started = await emailChange.startEmailChange({ user, newEmail, ip: '198.51.100.10' });
  assert.equal(started.ok, true);
  assert.equal(started.status, 200);

  const codeMail = captured.find((mail) => mail.to === newEmail);
  const code = extractCode(codeMail);
  assert.equal(JSON.stringify(started).includes(code), false, 'API result must not contain the one-time code');
  assert.equal(JSON.stringify(started).includes(code), false, 'code must never be in the API result');
  const notice = captured.find((mail) => mail.to === user.email && /Email change requested/i.test(mail.subject));
  assert.ok(notice, 'old address must receive a change-requested notice');
  assert.equal(notice?.html.includes(code), false, 'old address notice must not contain the code');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).pendingEmail, newEmail);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, user.email, 'email stays unchanged until the code is confirmed');

  const wrongCode = code === '000000' ? '111111' : '000000';
  const wrong = await emailChange.confirmEmailChange({ user, newEmail, code: wrongCode, ip: '198.51.100.10', currentSessionTokenHash: currentHash });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.status, 400);
  assert.equal(typeof wrong.attemptsLeft, 'number');

  const ok = await emailChange.confirmEmailChange({ user, newEmail, code, ip: '198.51.100.10', currentSessionTokenHash: currentHash });
  assert.equal(ok.ok, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.email, newEmail);
  assert.equal(JSON.stringify(ok).includes(code), false, 'code must never be in the API result');

  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(fresh.email, newEmail);
  assert.ok(fresh.emailVerifiedAt);
  assert.equal(fresh.pendingEmail, null);
  assert.equal(fresh.status, 'ACTIVE');

  const sessions = await prisma.session.findMany({ where: { userId: user.id }, select: { tokenHash: true } });
  assert.deepEqual(sessions.map((s) => s.tokenHash), [currentHash], 'other sessions must be revoked and the current one kept');

  const changedNotice = captured.find((mail) => mail.to === user.email && /email address was changed/i.test(mail.subject));
  assert.ok(changedNotice, 'old address must be notified after the change');
  assert.equal(changedNotice?.html.includes(code), false);

  const reused = await emailChange.confirmEmailChange({ user, newEmail, code, ip: '198.51.100.10', currentSessionTokenHash: currentHash });
  assert.equal(reused.ok, false, 'a confirmed code cannot be reused');
  assert.equal(JSON.stringify(reused).includes(code), false);

  const { verifyPassword } = await import('../src/lib/password-hash');
  assert.equal(await verifyPassword('OldPass!8', fresh.passwordHash), true, 'existing password must keep working');
});

test('email change: expired code is rejected', async () => {
  await setup();
  const user = await makeUser('expired');
  const newEmail = `${RUN}-expired-new@example.test`;
  emails.push(newEmail);
  const started = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(started.ok, true);
  const code = extractCode(captured.find((mail) => mail.to === newEmail));
  await prisma.emailOtp.updateMany({
    where: { email: newEmail, purpose: 'EMAIL_CHANGE', consumedAt: null },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  const result = await emailChange.confirmEmailChange({ user, newEmail, code });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.match(result.error ?? '', /expired|already used/i);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(fresh.email, user.email);
  assert.equal(fresh.pendingEmail, newEmail);
});

test('email change: an address already used by another account is rejected with a generic message and no code is sent', async () => {
  await setup();
  const user = await makeUser('taken-a');
  const other = await makeUser('taken-b');
  const before = captured.length;
  const result = await emailChange.startEmailChange({ user, newEmail: other.email });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.error, 'That email address cannot be used. Choose another address.');
  const sentToTaken = captured.slice(before).filter((mail) => mail.to === other.email);
  assert.equal(sentToTaken.length, 0, 'no code may be sent to the other account address');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).email, other.email);
});

test('email change: resend within cooldown is refused with a retry time; after cooldown a new code is sent and the old code stops working', async () => {
  await setup();
  const user = await makeUser('cooldown');
  const newEmail = `${RUN}-cooldown-new@example.test`;
  emails.push(newEmail);
  const first = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(first.ok, true);
  const oldCode = extractCode(captured.filter((mail) => mail.to === newEmail).at(-1));

  const during = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(during.ok, false);
  assert.equal(during.status, 429);
  assert.ok((during.retryAfterSeconds ?? 0) > 0, 'retry time must be returned');
  assert.match(during.error ?? '', /wait \d+ seconds/i);

  // Simulate the cooldown passing without waiting in the test.
  await prisma.emailOtp.updateMany({
    where: { email: newEmail, purpose: 'EMAIL_CHANGE', consumedAt: null },
    data: { createdAt: new Date(Date.now() - 5 * 60_000) },
  });
  const second = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(second.ok, true);
  const newCode = extractCode(captured.filter((mail) => mail.to === newEmail).at(-1));

  if (oldCode !== newCode) {
    const stale = await emailChange.confirmEmailChange({ user, newEmail, code: oldCode });
    assert.equal(stale.ok, false, 'the old code must no longer work after a resend');
    assert.match(stale.error ?? '', /invalid|already been used|not correct/i);
  }
  const confirmed = await emailChange.confirmEmailChange({ user, newEmail, code: newCode });
  assert.equal(confirmed.ok, true);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, newEmail);
});

test('email change: cooldown refusal sends no new email, keeps the old code valid and does not change the account', async () => {
  await setup();
  const user = await makeUser('cd-keep');
  const newEmail = `${RUN}-cd-keep-new@example.test`;
  emails.push(newEmail);
  const first = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(first.ok, true);
  const code = extractCode(captured.find((mail) => mail.to === newEmail));
  const sentBefore = captured.length;

  const during = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(during.ok, false);
  assert.equal(during.status, 429);
  assert.equal(JSON.stringify(during).includes(code), false, 'cooldown response must not contain the code');
  const sentDuring = captured.slice(sentBefore).filter((mail) => mail.to === newEmail || mail.to === user.email);
  assert.equal(sentDuring.length, 0, 'a refused resend must not send any email');
  assert.equal(await prisma.emailOtp.count({ where: { email: newEmail, purpose: 'EMAIL_CHANGE', consumedAt: null } }), 1, 'a refused resend must not create another code');

  const confirmed = await emailChange.confirmEmailChange({ user, newEmail, code });
  assert.equal(confirmed.ok, true, 'the code from the first request must still work after a refused resend');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, newEmail);
});

test('email change: wrong code keeps sessions, successful confirm revokes every other session', async () => {
  await setup();
  const user = await makeUser('revoke');
  const newEmail = `${RUN}-revoke-new@example.test`;
  emails.push(newEmail);
  const { sha256 } = await import('../src/lib/crypto');
  const currentHash = sha256('revoke-current-token');
  const otherHashes = [sha256('revoke-other-1'), sha256('revoke-other-2')];
  await prisma.session.createMany({
    data: [
      { userId: user.id, tokenHash: currentHash, csrfToken: 'rc1', expiresAt: new Date(Date.now() + 3600_000) },
      { userId: user.id, tokenHash: otherHashes[0], csrfToken: 'rc2', expiresAt: new Date(Date.now() + 3600_000) },
      { userId: user.id, tokenHash: otherHashes[1], csrfToken: 'rc3', expiresAt: new Date(Date.now() + 3600_000) },
    ],
  });
  const started = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(started.ok, true);
  const code = extractCode(captured.find((mail) => mail.to === newEmail));
  const wrongCode = code === '000000' ? '111111' : '000000';

  const wrong = await emailChange.confirmEmailChange({ user, newEmail, code: wrongCode, currentSessionTokenHash: currentHash });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.status, 400);
  assert.ok((wrong.attemptsLeft ?? 0) >= 0);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 3, 'a wrong code must not revoke sessions');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, user.email);

  const ok = await emailChange.confirmEmailChange({ user, newEmail, code, currentSessionTokenHash: currentHash });
  assert.equal(ok.ok, true);
  const remaining = await prisma.session.findMany({ where: { userId: user.id }, select: { tokenHash: true } });
  assert.deepEqual(remaining.map((s) => s.tokenHash), [currentHash], 'only the current session must remain');
  for (const hash of otherHashes) {
    assert.equal(remaining.some((s) => s.tokenHash === hash), false, 'other sessions must be revoked');
  }
});

test('email change: confirm with no current session hash revokes all sessions for that account', async () => {
  await setup();
  const user = await makeUser('revoke-all');
  const newEmail = `${RUN}-revoke-all-new@example.test`;
  emails.push(newEmail);
  await prisma.session.createMany({
    data: [
      { userId: user.id, tokenHash: `${RUN}-all-1`, csrfToken: 'ra1', expiresAt: new Date(Date.now() + 3600_000) },
      { userId: user.id, tokenHash: `${RUN}-all-2`, csrfToken: 'ra2', expiresAt: new Date(Date.now() + 3600_000) },
    ],
  });
  const started = await emailChange.startEmailChange({ user, newEmail });
  assert.equal(started.ok, true);
  const code = extractCode(captured.find((mail) => mail.to === newEmail));
  const ok = await emailChange.confirmEmailChange({ user, newEmail, code });
  assert.equal(ok.ok, true);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0, 'all sessions must be revoked when the current token is not supplied');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, newEmail);
});
