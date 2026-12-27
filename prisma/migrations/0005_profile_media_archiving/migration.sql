-- Swappy: additive profile media, email change, product media/tier flags and safe service archiving.
-- No existing rows are deleted or rewritten. Safe to run more than once.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "displayName" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarMime" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarUpdatedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarData" BYTEA;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pendingEmail" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pendingEmailRequestedAt" TIMESTAMP(3);

ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "imageMime" TEXT;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "imageUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "imageData" BYTEA;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "disabledTiers" TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE "HostingService" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "HostingService_userId_archivedAt_idx" ON "HostingService"("userId", "archivedAt");
