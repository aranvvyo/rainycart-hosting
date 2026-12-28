-- Swappy: additive Soulixer service assignment and order request tables.
-- No existing rows are deleted or rewritten. Safe to run more than once.

CREATE TABLE IF NOT EXISTS "SoulixerAssignment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "uuid" TEXT,
    "product" TEXT,
    "panelId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "assignedById" TEXT,
    "pausedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SoulixerAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SoulixerAssignment_serviceId_key" ON "SoulixerAssignment"("serviceId");
CREATE INDEX IF NOT EXISTS "SoulixerAssignment_userId_status_idx" ON "SoulixerAssignment"("userId", "status");
CREATE INDEX IF NOT EXISTS "SoulixerAssignment_status_idx" ON "SoulixerAssignment"("status");

DO $$ BEGIN
    ALTER TABLE "SoulixerAssignment" ADD CONSTRAINT "SoulixerAssignment_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "SoulixerOrderRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SoulixerOrderRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SoulixerOrderRequest_userId_createdAt_idx" ON "SoulixerOrderRequest"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "SoulixerOrderRequest_status_createdAt_idx" ON "SoulixerOrderRequest"("status", "createdAt");

DO $$ BEGIN
    ALTER TABLE "SoulixerOrderRequest" ADD CONSTRAINT "SoulixerOrderRequest_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
