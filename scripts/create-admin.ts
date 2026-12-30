// Creates or updates ONE super-admin account from environment variables.
// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create
// Never prints the email or password. Requires the SUPER_ADMIN role (run db:init-roles first).
import { PrismaClient } from '@prisma/client';
import { hash as argon2Hash, type Algorithm } from '@node-rs/argon2';

// Same Argon2id settings as src/lib/auth.ts.
const ARGON2_OPTIONS = {
  algorithm: 2 as Algorithm, // Argon2id
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

const MIN_PASSWORD_LENGTH = 8;

export function readAdminEnv(env: NodeJS.ProcessEnv = process.env): { email: string; password: string } {
  const email = (env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD ?? '';
  if (!email || !email.includes('@')) throw new Error('ADMIN_EMAIL is missing or not an email address.');
  if (!password) throw new Error('ADMIN_PASSWORD is missing.');
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  return { email, password };
}

async function main() {
  const { email, password } = readAdminEnv();
  const prisma = new PrismaClient();
  try {
    const role = await prisma.role.findUnique({ where: { key: 'SUPER_ADMIN' } });
    if (!role) throw new Error('SUPER_ADMIN role not found. Run `npm run db:init-roles -- --apply` first.');

    const passwordHash = await argon2Hash(password, ARGON2_OPTIONS);
    // Temporary: this account signs in with password only, so MFA is switched off for this row.
    await prisma.user.upsert({
      where: { email },
      create: {
        name: 'Swappy Admin',
        email,
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        twoFactorEnabled: false,
        twoFactorSecret: null,
        currency: 'INR',
        country: 'IN',
      },
      update: {
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        twoFactorEnabled: false,
        twoFactorSecret: null,
      },
    });
    console.log('Admin account is ready. Sign in at /staff-login with the email and password from the environment.');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module || process.argv[1]?.endsWith('create-admin.ts')) {
  main().catch((error) => {
    console.error(`create-admin failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  });
}
