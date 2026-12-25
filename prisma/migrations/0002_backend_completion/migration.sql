-- CreateEnum
CREATE TYPE "WithdrawalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('CUSTOMER_WALLET', 'RESELLER_WALLET', 'GATEWAY_CLEARING', 'ORDER_REVENUE', 'REFUND_EXPENSE', 'ADJUSTMENT', 'WITHDRAWAL_CLEARING', 'TRANSFER_CLEARING', 'AFFILIATE_EXPENSE');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "BillingCycle" ADD VALUE 'HOURLY';
ALTER TYPE "BillingCycle" ADD VALUE 'DAILY';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletTxType" ADD VALUE 'TRANSFER_IN';
ALTER TYPE "WalletTxType" ADD VALUE 'TRANSFER_OUT';
ALTER TYPE "WalletTxType" ADD VALUE 'WITHDRAWAL';
ALTER TYPE "WalletTxType" ADD VALUE 'DEPOSIT';
ALTER TYPE "WalletTxType" ADD VALUE 'WITHDRAWAL_REFUND';

-- AlterTable
ALTER TABLE "ApiLog" ADD COLUMN     "apiKeyId" TEXT,
ADD COLUMN     "resellerId" TEXT;

-- AlterTable
ALTER TABLE "BackgroundJob" ADD COLUMN     "deadLetterAt" TIMESTAMP(3),
ADD COLUMN     "idempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "CryptoTransaction" ADD COLUMN     "payAddress" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "resellerProfitUsd" DECIMAL(14,2),
ADD COLUMN     "resellerRetailUsd" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Renewal" ADD COLUMN     "gateway" TEXT,
ADD COLUMN     "idempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "ResellerApiKey" ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY['read', 'orders', 'services']::TEXT[];

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "balanceMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WalletTransaction" ADD COLUMN     "amountMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "balanceAfterMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "ledgerTransactionId" TEXT,
ADD COLUMN     "txRef" TEXT;

-- CreateTable
CREATE TABLE "LedgerTransaction" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "account" "LedgerAccountType" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "walletId" TEXT,
    "userId" TEXT,
    "resellerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletWithdrawal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "amountUsd" DECIMAL(14,2) NOT NULL,
    "payoutMethod" TEXT NOT NULL,
    "payoutDetailsEncrypted" TEXT NOT NULL,
    "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
    "adminNote" TEXT,
    "processedById" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_reference_key" ON "LedgerTransaction"("reference");

-- CreateIndex
CREATE INDEX "LedgerEntry_transactionId_idx" ON "LedgerEntry"("transactionId");

-- CreateIndex
CREATE INDEX "LedgerEntry_account_createdAt_idx" ON "LedgerEntry"("account", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_walletId_createdAt_idx" ON "LedgerEntry"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_userId_createdAt_idx" ON "WalletWithdrawal"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletWithdrawal_status_createdAt_idx" ON "WalletWithdrawal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ApiLog_resellerId_createdAt_idx" ON "ApiLog"("resellerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BackgroundJob_idempotencyKey_key" ON "BackgroundJob"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Renewal_idempotencyKey_key" ON "Renewal"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "WalletTransaction_txRef_key" ON "WalletTransaction"("txRef");

-- CreateIndex
CREATE INDEX "WalletTransaction_txRef_idx" ON "WalletTransaction"("txRef");

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_ledgerTransactionId_fkey" FOREIGN KEY ("ledgerTransactionId") REFERENCES "LedgerTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletWithdrawal" ADD CONSTRAINT "WalletWithdrawal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill minor-unit balances from existing USD balances (safe, additive data migration)
UPDATE "Wallet" SET "balanceMinor" = ROUND("balanceUsd" * 100)::BIGINT;
UPDATE "WalletTransaction" SET "amountMinor" = ROUND("amountUsd" * 100)::BIGINT, "balanceAfterMinor" = ROUND("balanceAfterUsd" * 100)::BIGINT;

-- Product billing cycle support
ALTER TABLE "Product" ADD COLUMN "supportedCycles" TEXT[] DEFAULT ARRAY['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL']::TEXT[];

-- Reseller wallet ledger
CREATE TABLE "ResellerTransaction" (
    "id" TEXT NOT NULL,
    "resellerId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "amountUsd" DECIMAL(14,2) NOT NULL,
    "balanceAfterMinor" BIGINT NOT NULL,
    "balanceAfterUsd" DECIMAL(14,2) NOT NULL,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "txRef" TEXT,
    "orderId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResellerTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ResellerTransaction_txRef_key" ON "ResellerTransaction"("txRef");
CREATE INDEX "ResellerTransaction_resellerId_createdAt_idx" ON "ResellerTransaction"("resellerId", "createdAt");
ALTER TABLE "ResellerTransaction" ADD CONSTRAINT "ResellerTransaction_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
UPDATE "Reseller" SET "walletBalanceUsd" = "walletBalanceUsd";
