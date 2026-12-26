#!/usr/bin/env node
/**
 * Safe PostgreSQL logical backup helper.
 * - Requires pg_dump (on PATH or PG_DUMP_BIN). Never pretends a backup worked.
 * - Writes a compressed custom-format dump to BACKUP_DIR with a UTC timestamp.
 * - Prunes dumps older than BACKUP_RETENTION_DAYS (default 14).
 * - Does not print or store DATABASE_URL in the backup filename or logs.
 *
 * Usage: node scripts/backup-db.mjs
 * Restore (test in a separate database first):
 *   createdb swappy_restore_test
 *   pg_restore --clean --if-exists --no-owner --dbname "$RESTORE_DATABASE_URL" backups/swappy-YYYYMMDDTHHMMSSZ.dump
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

try {
  const envFile = fs.readFileSync('.env', 'utf8');
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^"|"$/g, '');
    }
  }
} catch {
  /* env injected by the environment */
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set. Backup aborted.');
  process.exit(1);
}
const pgDump = process.env.PG_DUMP_BIN || 'pg_dump';
const check = spawnSync(pgDump, ['--version'], { encoding: 'utf8' });
if (check.error || check.status !== 0) {
  console.error(`pg_dump is not available (${pgDump}). Install PostgreSQL client tools or set PG_DUMP_BIN. No backup was created.`);
  process.exit(1);
}
const outDir = path.resolve(process.env.BACKUP_DIR || 'backups');
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const file = path.join(outDir, `swappy-${stamp}.dump`);
const result = spawnSync(pgDump, ['--format=custom', '--no-owner', '--no-privileges', '--file', file, databaseUrl], { stdio: ['ignore', 'inherit', 'inherit'] });
if (result.status !== 0) {
  fs.rmSync(file, { force: true });
  console.error('pg_dump failed. No backup file was kept.');
  process.exit(result.status ?? 1);
}
const size = fs.statSync(file).size;
if (size < 100) {
  fs.rmSync(file, { force: true });
  console.error('Backup file is unexpectedly small. Removed and aborted.');
  process.exit(1);
}
const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 14);
const cutoff = Date.now() - Math.max(1, retentionDays) * 86400000;
let pruned = 0;
for (const name of fs.readdirSync(outDir)) {
  if (!/^swappy-.*\.dump$/.test(name)) continue;
  const full = path.join(outDir, name);
  if (fs.statSync(full).mtimeMs < cutoff) {
    fs.rmSync(full, { force: true });
    pruned += 1;
  }
}
console.log(JSON.stringify({ ok: true, file, bytes: size, retainedDays: retentionDays, pruned }));
