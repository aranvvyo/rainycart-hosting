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
const tsxBin = path.join(process.cwd(), 'node_modules', '.bin', 'tsx');
const scriptPath = path.join(process.cwd(), 'scripts', 'create-admin.ts');
let prisma: typeof import('../src/lib/prisma').prisma | undefined;

function runScript(extraEnv: Record<string, string | undefined>) {
  const env: Record<string, string | undefined> = { ...process.env };
  // Never inherit admin credentials from the shell or .env.
  delete env.ADMIN_EMAIL;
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
  await prisma.user.deleteMany({ where: { email } }).catch(() => null);
  await prisma.$disconnect().catch(() => null);
});

test('create-admin rejects missing or short credentials and never prints the password', () => {
  const longPassword = `S3cret!Long-${crypto.randomBytes(4).toString('hex')}`;
  const shortPassword = 'Sh0rt!7';
  const cases = [
    { name: 'missing email', env: { ADMIN_EMAIL: undefined, ADMIN_PASSWORD: longPassword }, expected: /ADMIN_EMAIL is missing/ },
    { name: 'missing password', env: { ADMIN_EMAIL: email, ADMIN_PASSWORD: undefined }, expected: /ADMIN_PASSWORD is missing/ },
    { name: 'short password', env: { ADMIN_EMAIL: email, ADMIN_PASSWORD: shortPassword }, expected: /at least 8 characters/ },
  ];
  for (const entry of cases) {
    const result = runScript(entry.env);
    assert.notEqual(result.status, 0, `${entry.name}: script must exit non-zero`);
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    assert.match(output, /Admin bootstrap failed/, `${entry.name}: must print a failure message`);
    assert.match(output, entry.expected, `${entry.name}: failure reason must be clear`);
    assert.equal(output.includes(shortPassword), false, `${entry.name}: short password must never be printed`);
    assert.equal(output.includes(longPassword), false, `${entry.name}: password must never be printed`);
    assert.equal(output.includes(email), false, `${entry.name}: email must not be printed`);
    assert.doesNotMatch(output, /Admin bootstrap succeeded/, `${entry.name}: must not report success`);
  }
});

test('create-admin upserts one ACTIVE verified SUPER_ADMIN with the app Argon2id hash and is idempotent', async () => {
  prisma = (await import('../src/lib/prisma')).prisma;
  await prisma.role.upsert({
    where: { key: 'SUPER_ADMIN' },
    create: { key: 'SUPER_ADMIN', name: 'Super Admin', isStaff: true },
    update: {},
  });

  const password1 = `Adm!nPass1-${crypto.randomBytes(4).toString('hex')}`;
  const first = runScript({ ADMIN_EMAIL: email, ADMIN_PASSWORD: password1 });
  const output1 = `${first.stdout ?? ''}\n${first.stderr ?? ''}`;
  assert.equal(first.status, 0, output1);
  assert.match(output1, /Admin bootstrap succeeded/);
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

  // Run again with a different password and an uppercase email: still one row, same user id.
  const password2 = `Adm!nPass2-${crypto.randomBytes(4).toString('hex')}`;
  const second = runScript({ ADMIN_EMAIL: email.toUpperCase(), ADMIN_PASSWORD: password2 });
  const output2 = `${second.stdout ?? ''}\n${second.stderr ?? ''}`;
  assert.equal(second.status, 0, output2);
  assert.match(output2, /Admin bootstrap succeeded/);
  assert.equal(output2.includes(password2), false, 'second run output must not contain the password');
  assert.equal(output2.includes(email.toUpperCase()), false, 'second run output must not contain the email');

  const rows = await prisma.user.findMany({ where: { email: { equals: email, mode: 'insensitive' } } });
  assert.equal(rows.length, 1, 'repeated runs must not create duplicate users');
  assert.equal(rows[0].id, created.id, 'repeated runs must update the same user row');
  assert.equal(await verifyPassword(password2, rows[0].passwordHash), true, 'new password must replace the hash');
  assert.equal(await verifyPassword(password1, rows[0].passwordHash), false, 'old password must not verify');
});

test('create-admin refuses invalid email before touching the database', () => {
  const password = `Adm!nPass3-${crypto.randomBytes(4).toString('hex')}`;
  const result = runScript({ ADMIN_EMAIL: 'not-an-email', ADMIN_PASSWORD: password });
  assert.notEqual(result.status, 0);
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  assert.match(output, /ADMIN_EMAIL is not a valid email address/);
  assert.equal(output.includes(password), false);
});
