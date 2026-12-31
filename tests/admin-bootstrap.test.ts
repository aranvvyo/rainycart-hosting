import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

// Integration tests only ever target the dedicated test database when TEST_DATABASE_URL is set.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const RUN = `admin-bootstrap-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const email = `${RUN}@example.test`;
const customerEmail = `${RUN}-customer@example.test`;
const tsxBin = path.join(process.cwd(), 'node_modules', '.bin', 'tsx');
const scriptPath = path.join(process.cwd(), 'scripts', 'create-admin.ts');
let prisma: typeof import('../src/lib/prisma').prisma | undefined;

function runScript(extraEnv: Record<string, string | undefined>) {
  const env: Record<string, string | undefined> = { ...process.env };
  // Never inherit admin credentials from the shell or .env.
  delete env.ADMIN_EMAIL;
  delete env.ADMIN_INITIAL_PASSWORD;
  delete env.ADMIN_PASSWORD;
  if (process.env.DATABASE_URL) env.DATABASE_URL = process.env.DATABASE_URL;
  for (const [key, value] of Object.entries(extraEnv)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return spawnSync(tsxBin, [scriptPath], { encoding: 'utf8', timeout: 30_000, env: env as NodeJS.ProcessEnv });
}

after(async () => {
  if (!prisma) return;
  await prisma.user.deleteMany({ where: { email: { in: [email, customerEmail] } } }).catch(() => null);
  await prisma.$disconnect().catch(() => null);
});

test('create-admin rejects missing or invalid credentials and never prints the password', () => {
  const password = `S3cret!Long-${crypto.randomBytes(4).toString('hex')}`;
  const shortPassword = 'short7!';
  const cases = [
    { name: 'missing email', env: { ADMIN_EMAIL: undefined, ADMIN_INITIAL_PASSWORD: password }, expected: /ADMIN_EMAIL is missing/ },
    { name: 'missing password', env: { ADMIN_EMAIL: email, ADMIN_INITIAL_PASSWORD: undefined, ADMIN_PASSWORD: undefined }, expected: /ADMIN_INITIAL_PASSWORD \(or ADMIN_PASSWORD\) is missing/ },
    { name: 'short password', env: { ADMIN_EMAIL: email, ADMIN_INITIAL_PASSWORD: shortPassword }, expected: /at least 8 characters/ },
    { name: 'invalid email', env: { ADMIN_EMAIL: 'not-an-email', ADMIN_INITIAL_PASSWORD: password }, expected: /not a valid email/ },
  ];
  for (const entry of cases) {
    const result = runScript(entry.env);
    assert.notEqual(result.status, 0, `${entry.name}: script must exit non-zero`);
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    assert.match(output, /Admin bootstrap failed/, `${entry.name}: must print a failure message`);
    assert.match(output, entry.expected, `${entry.name}: failure reason must be clear`);
    assert.equal(output.includes(shortPassword), false, `${entry.name}: short password must never be printed`);
    assert.equal(output.includes(password), false, `${entry.name}: password must never be printed`);
    assert.equal(output.includes(email), false, `${entry.name}: email must not be printed`);
    assert.doesNotMatch(output, /Admin bootstrap succeeded/, `${entry.name}: must not report success`);
  }
});

test('create-admin creates one ACTIVE verified SUPER_ADMIN with Argon2id and keeps an existing password', async () => {
  prisma = (await import('../src/lib/prisma')).prisma;
  await prisma.role.upsert({
    where: { key: 'SUPER_ADMIN' },
    create: { key: 'SUPER_ADMIN', name: 'Super Admin', isStaff: true },
    update: { isStaff: true },
  });

  // The initial password follows the normal 8-character minimum.
  const password1 = `Swappy!8-${crypto.randomBytes(2).toString('hex')}`;
  const first = runScript({ ADMIN_EMAIL: email, ADMIN_INITIAL_PASSWORD: password1 });
  const output1 = `${first.stdout ?? ''}\n${first.stderr ?? ''}`;
  assert.equal(first.status, 0, output1);
  assert.match(output1, /Admin bootstrap succeeded/);
  assert.match(output1, /initial administrator created/);
  assert.equal(output1.includes(password1), false, 'first run output must not contain the password');
  assert.equal(output1.includes(email), false, 'first run output must not contain the email');

  const created = await prisma.user.findUniqueOrThrow({ where: { email }, include: { role: true } });
  assert.equal(created.role.key, 'SUPER_ADMIN');
  assert.equal(created.status, 'ACTIVE');
  assert.ok(created.emailVerifiedAt, 'email must be verified');
  assert.match(created.passwordHash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/, 'must use the app Argon2id parameters');
  const { verifyPassword, hashPassword } = await import('../src/lib/password-hash');
  assert.equal(await verifyPassword(password1, created.passwordHash), true, 'stored hash must verify the password');
  assert.equal(await verifyPassword('wrong-password', created.passwordHash), false);

  // Same Argon2id settings as a hash produced by the app helper.
  const appHash = await hashPassword(password1);
  assert.equal(appHash.split('$').slice(1, 4).join('$'), created.passwordHash.split('$').slice(1, 4).join('$'), 'hash parameters must match the app');

  // Re-run with a different password and an uppercase email: still one row, same hash, password unchanged.
  const password2 = `Adm!nPass2-${crypto.randomBytes(4).toString('hex')}`;
  const second = runScript({ ADMIN_EMAIL: email.toUpperCase(), ADMIN_INITIAL_PASSWORD: password2 });
  const output2 = `${second.stdout ?? ''}\n${second.stderr ?? ''}`;
  assert.equal(second.status, 0, output2);
  assert.match(output2, /Admin bootstrap succeeded/);
  assert.match(output2, /password was not changed/);
  assert.equal(output2.includes(password2), false, 'second run output must not contain the password');
  assert.equal(output2.includes(email.toUpperCase()), false, 'second run output must not contain the email');

  const rows = await prisma.user.findMany({ where: { email: { equals: email, mode: 'insensitive' } } });
  assert.equal(rows.length, 1, 'repeated runs must not create duplicate users');
  assert.equal(rows[0].id, created.id, 'repeated runs must reuse the same user row');
  assert.equal(rows[0].passwordHash, created.passwordHash, 'existing password hash must not be overwritten');
  assert.equal(await verifyPassword(password1, rows[0].passwordHash), true, 'original password must still work');
  assert.equal(await verifyPassword(password2, rows[0].passwordHash), false, 'new environment password must not replace the existing hash');
});

test('create-admin refuses to convert an existing customer account into an administrator', async () => {
  prisma = (await import('../src/lib/prisma')).prisma;
  const customerRole = await prisma.role.upsert({
    where: { key: 'CUSTOMER' },
    create: { key: 'CUSTOMER', name: 'Customer', isStaff: false },
    update: { isStaff: false },
  });
  const { hashPassword, verifyPassword } = await import('../src/lib/password-hash');
  const originalHash = await hashPassword('customer-original-password');
  const customer = await prisma.user.create({
    data: { name: 'Existing Customer', email: customerEmail, passwordHash: originalHash, roleId: customerRole.id, status: 'ACTIVE' },
  });
  const result = runScript({ ADMIN_EMAIL: customerEmail, ADMIN_INITIAL_PASSWORD: 'Swappy!8-customer' });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  assert.notEqual(result.status, 0, 'must refuse to promote the customer');
  assert.match(output, /belongs to a customer account/);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: customer.id }, include: { role: true } });
  assert.equal(fresh.role.key, 'CUSTOMER');
  assert.equal(fresh.passwordHash, originalHash);
  assert.equal(await verifyPassword('customer-original-password', fresh.passwordHash), true);
  assert.equal(output.includes('Swappy!8-customer'), false);
});

test('configured admin details match in constant time and fail when env is missing', async () => {
  const { matchesConfiguredAdmin } = await import('../src/lib/admin-bootstrap');
  const password = 'Swappy!8-owner';
  const env = { ADMIN_EMAIL: 'Owner@Example.com', ADMIN_INITIAL_PASSWORD: password };
  assert.equal(matchesConfiguredAdmin({ email: ' owner@example.com ', password }, env), true);
  assert.equal(matchesConfiguredAdmin({ email: 'owner@example.com', password: 'wrong-password' }, env), false);
  assert.equal(matchesConfiguredAdmin({ email: 'other@example.com', password }, env), false);
  assert.equal(matchesConfiguredAdmin({ email: 'owner@example.com', password }, {}), false);
  // ADMIN_PASSWORD is accepted as a fallback when ADMIN_INITIAL_PASSWORD is absent.
  const legacyEnv = { ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: password };
  assert.equal(matchesConfiguredAdmin({ email: 'owner@example.com', password }, legacyEnv), true);
});

test('create-admin accepts ADMIN_PASSWORD as a fallback and still never overwrites an existing password', async () => {
  prisma = (await import('../src/lib/prisma')).prisma;
  await prisma.role.upsert({
    where: { key: 'SUPER_ADMIN' },
    create: { key: 'SUPER_ADMIN', name: 'Super Admin', isStaff: true },
    update: { isStaff: true },
  });
  const legacyEmail = `${RUN}-legacy@example.test`;
  const legacyPassword = `Legacy!8-${crypto.randomBytes(4).toString('hex')}`;
  const replacement = `Replace!8-${crypto.randomBytes(4).toString('hex')}`;
  try {
    const first = runScript({ ADMIN_EMAIL: legacyEmail, ADMIN_PASSWORD: legacyPassword });
    const output1 = `${first.stdout ?? ''}\n${first.stderr ?? ''}`;
    assert.equal(first.status, 0, output1);
    assert.match(output1, /initial administrator created/);
    assert.equal(output1.includes(legacyPassword), false);

    const second = runScript({ ADMIN_EMAIL: legacyEmail, ADMIN_PASSWORD: replacement });
    const output2 = `${second.stdout ?? ''}\n${second.stderr ?? ''}`;
    assert.equal(second.status, 0, output2);
    assert.match(output2, /password was not changed/);

    const row = await prisma.user.findUniqueOrThrow({ where: { email: legacyEmail } });
    const { verifyPassword } = await import('../src/lib/password-hash');
    assert.equal(await verifyPassword(legacyPassword, row.passwordHash), true);
    assert.equal(await verifyPassword(replacement, row.passwordHash), false);
  } finally {
    await prisma.user.deleteMany({ where: { email: legacyEmail } }).catch(() => null);
  }
});
