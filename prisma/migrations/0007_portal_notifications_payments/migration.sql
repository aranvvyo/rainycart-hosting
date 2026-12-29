-- Swappy: additive customer portal, notification, ban and price-sync additions.
-- No existing rows are deleted or rewritten. Safe to run more than once.

ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'BANNED';

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "customerDescription" TEXT;

ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "kind" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "dedupeKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

CREATE TABLE IF NOT EXISTS "AdminFavorite" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminFavorite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AdminFavorite_adminId_customerId_key" ON "AdminFavorite"("adminId", "customerId");
CREATE INDEX IF NOT EXISTS "AdminFavorite_adminId_createdAt_idx" ON "AdminFavorite"("adminId", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminFavorite_customerId_idx" ON "AdminFavorite"("customerId");

CREATE TABLE IF NOT EXISTS "PriceHistory" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "oldPriceUsd" DECIMAL(12,2),
    "newPriceUsd" DECIMAL(12,2) NOT NULL,
    "changePercent" DECIMAL(8,3),
    "source" TEXT NOT NULL,
    "reason" TEXT,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceHistory_productId_createdAt_idx" ON "PriceHistory"("productId", "createdAt");
CREATE INDEX IF NOT EXISTS "PriceHistory_createdAt_idx" ON "PriceHistory"("createdAt");

CREATE TABLE IF NOT EXISTS "PriceSyncQueue" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "oldPriceUsd" DECIMAL(12,2),
    "proposedPriceUsd" DECIMAL(12,2) NOT NULL,
    "changePercent" DECIMAL(8,3),
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceSyncQueue_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceSyncQueue_status_createdAt_idx" ON "PriceSyncQueue"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "PriceSyncQueue_productId_idx" ON "PriceSyncQueue"("productId");

CREATE TABLE IF NOT EXISTS "PriceSyncRun" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "changed" INTEGER NOT NULL DEFAULT 0,
    "queued" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "message" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "PriceSyncRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceSyncRun_startedAt_idx" ON "PriceSyncRun"("startedAt");
