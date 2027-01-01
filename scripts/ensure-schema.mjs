// Applies additive schema changes safely before a build/deploy.
// Each SQL file is idempotent, so this works whether or not the database already
// has Prisma migration history. It never deletes or rewrites existing rows.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const files = [
  'prisma/migrations/0004_admin_team_refunds_health/migration.sql',
  'prisma/migrations/0005_profile_media_archiving/migration.sql',
  'prisma/migrations/0006_soulixer_services/migration.sql',
  'prisma/migrations/0007_portal_notifications_payments/migration.sql',
  'prisma/migrations/0008_oauth_email_change/migration.sql',
];

for (const file of files) {
  if (!existsSync(file)) {
    console.error(`[ensure-schema] Missing ${file}`);
    process.exit(1);
  }
  try {
    execFileSync('npx', ['prisma', 'db', 'execute', '--file', file, '--schema', 'prisma/schema.prisma'], {
      stdio: 'inherit',
      env: process.env,
    });
    console.log(`[ensure-schema] Additive schema check applied: ${file}`);
  } catch (error) {
    console.error(`[ensure-schema] Schema update failed: ${file}`, error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
