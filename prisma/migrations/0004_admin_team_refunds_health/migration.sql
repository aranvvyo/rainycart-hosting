-- Swappy: additive admin team, login history, refund requests, service health and ticket attachments.
-- No existing rows are deleted or rewritten.

CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "RefundMethod" AS ENUM ('WALLET', 'ORIGINAL');

ALTER TABLE "Product" ADD COLUMN "resellerPriceUsd" DECIMAL(12,2);
ALTER TABLE "Product" ADD COLUMN "regionalPricing" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "Supplier" ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "Supplier" ADD COLUMN "fallbackSupplierId" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "responseTimeMs" INTEGER;
ALTER TABLE "Supplier" ADD COLUMN "successCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Supplier" ADD COLUMN "errorCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "TicketMessage" ADD COLUMN "isInternal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TicketMessage" ADD COLUMN "attachmentName" TEXT;
ALTER TABLE "TicketMessage" ADD COLUMN "attachmentMime" TEXT;
ALTER TABLE "TicketMessage" ADD COLUMN "attachmentSize" INTEGER;
ALTER TABLE "TicketMessage" ADD COLUMN "attachmentData" BYTEA;

CREATE TABLE "AdminInvite" (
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

CREATE UNIQUE INDEX "AdminInvite_tokenHash_key" ON "AdminInvite"("tokenHash");
CREATE INDEX "AdminInvite_email_status_idx" ON "AdminInvite"("email", "status");
CREATE INDEX "AdminInvite_status_expiresAt_idx" ON "AdminInvite"("status", "expiresAt");

ALTER TABLE "AdminInvite" ADD CONSTRAINT "AdminInvite_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AdminInvite" ADD CONSTRAINT "AdminInvite_invitedById_fkey"
    FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "LoginEvent" (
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

CREATE INDEX "LoginEvent_email_createdAt_idx" ON "LoginEvent"("email", "createdAt");
CREATE INDEX "LoginEvent_actor_success_createdAt_idx" ON "LoginEvent"("actor", "success", "createdAt");
CREATE INDEX "LoginEvent_userId_createdAt_idx" ON "LoginEvent"("userId", "createdAt");

ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "RefundRequest" (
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

CREATE UNIQUE INDEX "RefundRequest_refundNumber_key" ON "RefundRequest"("refundNumber");
CREATE INDEX "RefundRequest_userId_createdAt_idx" ON "RefundRequest"("userId", "createdAt");
CREATE INDEX "RefundRequest_orderId_status_idx" ON "RefundRequest"("orderId", "status");
CREATE INDEX "RefundRequest_status_createdAt_idx" ON "RefundRequest"("status", "createdAt");

ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_processedById_fkey"
    FOREIGN KEY ("processedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_fallbackSupplierId_fkey"
    FOREIGN KEY ("fallbackSupplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Grant the new admin team permission to existing administrator roles.
INSERT INTO "Permission" ("id", "key", "description")
VALUES ('perm_admins_manage', 'admins.manage', 'Invite, activate, suspend and revoke administrator accounts')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r, "Permission" p
WHERE p."key" = 'admins.manage' AND r."key" IN ('SUPER_ADMIN', 'ADMIN')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
