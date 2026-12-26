-- Swappy: additive admin team, login history, refund requests, service health and ticket attachments.
-- No existing rows are deleted or rewritten. Safe to run more than once.

DO $$ BEGIN
    CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE "RefundMethod" AS ENUM ('WALLET', 'ORIGINAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "resellerPriceUsd" DECIMAL(12,2);
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "regionalPricing" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "fallbackSupplierId" TEXT;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "responseTimeMs" INTEGER;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "successCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "errorCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "TicketMessage" ADD COLUMN IF NOT EXISTS "isInternal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TicketMessage" ADD COLUMN IF NOT EXISTS "attachmentName" TEXT;
ALTER TABLE "TicketMessage" ADD COLUMN IF NOT EXISTS "attachmentMime" TEXT;
ALTER TABLE "TicketMessage" ADD COLUMN IF NOT EXISTS "attachmentSize" INTEGER;
ALTER TABLE "TicketMessage" ADD COLUMN IF NOT EXISTS "attachmentData" BYTEA;

CREATE TABLE IF NOT EXISTS "AdminInvite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "invitedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AdminInvite_tokenHash_key" ON "AdminInvite"("tokenHash");
CREATE INDEX IF NOT EXISTS "AdminInvite_email_status_idx" ON "AdminInvite"("email", "status");
CREATE INDEX IF NOT EXISTS "AdminInvite_status_expiresAt_idx" ON "AdminInvite"("status", "expiresAt");

DO $$ BEGIN
    ALTER TABLE "AdminInvite" ADD CONSTRAINT "AdminInvite_roleId_fkey"
        FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "AdminInvite" ADD CONSTRAINT "AdminInvite_invitedById_fkey"
        FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "LoginEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "success" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LoginEvent_email_createdAt_idx" ON "LoginEvent"("email", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginEvent_actor_success_createdAt_idx" ON "LoginEvent"("actor", "success", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginEvent_userId_createdAt_idx" ON "LoginEvent"("userId", "createdAt");

DO $$ BEGIN
    ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "RefundRequest" (
    "id" TEXT NOT NULL,
    "refundNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "paymentId" TEXT,
    "amountMinor" BIGINT NOT NULL,
    "amountUsd" DECIMAL(14,2) NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'USD',
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "method" "RefundMethod" NOT NULL DEFAULT 'WALLET',
    "adminNote" TEXT,
    "processedById" TEXT,
    "processedAt" TIMESTAMP(3),
    "ledgerReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RefundRequest_refundNumber_key" ON "RefundRequest"("refundNumber");
CREATE INDEX IF NOT EXISTS "RefundRequest_userId_createdAt_idx" ON "RefundRequest"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRequest_orderId_status_idx" ON "RefundRequest"("orderId", "status");
CREATE INDEX IF NOT EXISTS "RefundRequest_status_createdAt_idx" ON "RefundRequest"("status", "createdAt");

DO $$ BEGIN
    ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_orderId_fkey"
        FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_processedById_fkey"
        FOREIGN KEY ("processedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_fallbackSupplierId_fkey"
        FOREIGN KEY ("fallbackSupplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Grant the new admin team permission to existing administrator roles.
INSERT INTO "Permission" ("id", "key", "description")
VALUES ('perm_admins_manage', 'admins.manage', 'Invite, activate, suspend and revoke administrator accounts')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r, "Permission" p
WHERE p."key" = 'admins.manage' AND r."key" IN ('SUPER_ADMIN', 'ADMIN')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
