// Applies the additive 0004 schema change safely before a build/deploy.
// The SQL is idempotent, so this works whether or not the database already
// has Prisma migration history. It never deletes or rewrites existing rows.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const file = 'prisma/migrations/0004_admin_team_refunds_health/migration.sql';
if (!existsSync(file)) {
  console.error(`[ensure-schema] Missing ${file}`);
  process.exit(1);
}

try {
  execFileSync('npx', ['prisma', 'db', 'execute', '--file', file, '--schema', 'prisma/schema.prisma'], {
    stdio: 'inherit',
    env: process.env,
  });
  console.log('[ensure-schema] Additive schema check applied.');
} catch (error) {
  console.error('[ensure-schema] Schema update failed.', error instanceof Error ? error.message : error);
  process.exit(1);
}
