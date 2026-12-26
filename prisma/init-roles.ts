/**
 * Safe production initialiser for system roles and permissions.
 *
 * What it does:
 *   - Creates any permission key that does not exist yet.
 *   - Creates any system role that does not exist yet, with its default permissions.
 *
 * What it never does:
 *   - Update, rename or re-link an existing role (admins may have changed it on purpose).
 *   - Delete anything.
 *   - Read or change users, wallets, orders, invoices, products, settings or payments.
 *   - Create customers, admins, demo data or any password.
 *
 * Usage:
 *   npm run db:init-roles            # dry run: prints the plan, writes nothing
 *   npm run db:init-roles -- --apply # performs the creates in one transaction
 *
 * Safe to run repeatedly: a second run finds everything present and does nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ROLES, PERMISSIONS, ROLE_PERMISSIONS } from './rbac-defaults';

// Load .env without extra dependencies when run directly with tsx (same approach as seed.ts).
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^"|"$/g, '');
      }
    }
  }
}

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

async function main() {
  const existingPermissions = new Map((await prisma.permission.findMany({ select: { key: true, id: true } })).map((p) => [p.key, p.id]));
  const existingRoleKeys = new Set((await prisma.role.findMany({ select: { key: true } })).map((r) => r.key));

  const permissionsToCreate = Object.entries(PERMISSIONS).filter(([key]) => !existingPermissions.has(key));
  const rolesToCreate = ROLES.filter((role) => !existingRoleKeys.has(role.key));
  const rolesKept = ROLES.filter((role) => existingRoleKeys.has(role.key)).map((role) => role.key);

  console.log(`Mode: ${apply ? 'APPLY' : 'DRY RUN (no writes)'}`);
  console.log(`Permissions to create: ${permissionsToCreate.length} of ${Object.keys(PERMISSIONS).length}`);
  console.log(`  ${permissionsToCreate.map(([key]) => key).join(', ') || '(none)'}`);
  console.log(`Roles to create: ${rolesToCreate.length} of ${ROLES.length}`);
  console.log(`  ${rolesToCreate.map((role) => role.key).join(', ') || '(none)'}`);
  console.log(`Existing roles left untouched: ${rolesKept.join(', ') || '(none)'}`);

  if (!apply) {
    console.log('Dry run only. Re-run with --apply to write these rows.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    for (const [key, description] of permissionsToCreate) {
      const row = await tx.permission.create({ data: { key, description } });
      existingPermissions.set(key, row.id);
    }
    for (const role of rolesToCreate) {
      const row = await tx.role.create({
        data: { key: role.key, name: role.name, description: role.description, isStaff: role.isStaff },
      });
      for (const permissionKey of ROLE_PERMISSIONS[role.key] ?? []) {
        const permissionId = existingPermissions.get(permissionKey);
        if (!permissionId) throw new Error(`Permission ${permissionKey} is missing; aborting without changes.`);
        await tx.rolePermission.create({ data: { roleId: row.id, permissionId } });
      }
    }
  });

  const customer = await prisma.role.findUnique({ where: { key: 'CUSTOMER' }, select: { id: true } });
  if (!customer) throw new Error('Verification failed: CUSTOMER role still missing after apply.');
  console.log('Role initialisation complete. CUSTOMER role is present.');
}

main()
  .catch((error) => {
    console.error('Role initialisation failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
