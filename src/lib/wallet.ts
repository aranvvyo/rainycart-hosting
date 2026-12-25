import 'server-only';
import crypto from 'node:crypto';
import type { LedgerAccountType, LedgerDirection, Prisma, WalletTxType } from '@prisma/client';
import { prisma } from './prisma';
import { encryptSecret, decryptSecret } from './crypto';
import { getSetting } from './settings';

type Db = Prisma.TransactionClient | typeof prisma;

export class WalletError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'WalletError';
    this.status = status;
  }
}

/** Converts a USD amount (number or decimal string) to integer cents without float drift. */
export function usdToMinor(value: number | string | { toString(): string }): bigint {
  const raw = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : value.toString();
  const trimmed = raw.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) throw new WalletError('Invalid money amount.');
  const negative = trimmed.startsWith('-');
  const [whole, fraction = ''] = trimmed.replace('-', '').split('.');
  const cents = `${fraction}000`.slice(0, 3);
  let minor = BigInt(whole || '0') * 100n + BigInt(cents.slice(0, 2));
  if (Number(cents[2]) >= 5) minor += 1n;
  return negative ? -minor : minor;
}

/** Canonical USD decimal string for Prisma Decimal(14,2) mirror columns. */
export function minorToUsdString(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${cents}`;
}

export function minorToNumber(minor: bigint): number {
  return Number(minor) / 100;
}

export function newReference(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

export async function getWalletConfig(): Promise<{
  transfersEnabled: boolean;
  withdrawalsEnabled: boolean;
  minWithdrawalUsd: number;
  autoRenewEnabled: boolean;
  graceDays: number;
}> {
  const [transfersEnabled, withdrawalsEnabled, minWithdrawalUsd, autoRenewEnabled, graceDays] = await Promise.all([
    getSetting<boolean>('wallet.transfersEnabled', false),
    getSetting<boolean>('wallet.withdrawalsEnabled', false),
    getSetting<number>('wallet.minWithdrawalUsd', 10),
    getSetting<boolean>('renewals.autoRenewEnabled', true),
    getSetting<number>('renewals.graceDays', 3),
  ]);
  return {
    transfersEnabled: Boolean(transfersEnabled),
    withdrawalsEnabled: Boolean(withdrawalsEnabled),
    minWithdrawalUsd: Number.isFinite(Number(minWithdrawalUsd)) && Number(minWithdrawalUsd) > 0 ? Number(minWithdrawalUsd) : 10,
    autoRenewEnabled: autoRenewEnabled === undefined ? true : Boolean(autoRenewEnabled),
    graceDays: Number.isFinite(Number(graceDays)) && Number(graceDays) >= 0 ? Math.floor(Number(graceDays)) : 3,
  };
}

async function lockWallet(tx: Prisma.TransactionClient, userId: string) {
  // Create the wallet first (idempotent), then lock the row to serialise all balance changes.
  await tx.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
  await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`;
  return tx.wallet.findUniqueOrThrow({ where: { userId } });
}

export interface WalletMovementInput {
  userId: string;
  /** Positive amount in USD minor units. Direction controls sign. */
  amountMinor: bigint;
  direction: LedgerDirection;
  type: WalletTxType;
  description: string;
  /** Globally unique idempotency reference. Duplicate calls return the original movement. */
  txRef: string;
  counterAccount: LedgerAccountType;
  reference?: string | null;
  createdById?: string | null;
  resellerId?: string | null;
  metadata?: Record<string, unknown>;
  /** Only true for controlled internal corrections; customer operations never allow overdrafts. */
  allowNegative?: boolean;
  db?: Prisma.TransactionClient;
}

/**
 * Posts a balanced double-entry movement against a customer wallet.
 * Debit = money leaving the customer wallet; Credit = money entering it.
 * For the customer wallet liability account: CREDIT increases the balance, DEBIT decreases it.
 */
export async function postWalletMovement(input: WalletMovementInput) {
  if (input.amountMinor <= 0n) throw new WalletError('Wallet movement amount must be positive.');
  const run = async (tx: Prisma.TransactionClient) => {
    const existing = await tx.walletTransaction.findUnique({ where: { txRef: input.txRef }, include: { ledgerTransaction: { include: { entries: true } } } });
    if (existing) return { duplicate: true as const, transaction: existing, balanceMinor: existing.balanceAfterMinor };

    const wallet = await lockWallet(tx, input.userId);
    const delta = input.direction === 'CREDIT' ? input.amountMinor : -input.amountMinor;
    const next = wallet.balanceMinor + delta;
    if (next < 0n && !input.allowNegative) throw new WalletError('Insufficient wallet balance.', 402);

    const ledger = await tx.ledgerTransaction.create({
      data: {
        reference: input.txRef,
        type: input.type,
        description: input.description,
        currency: 'USD',
        metadata: { ...(input.metadata ?? {}), userId: input.userId, amountMinor: input.amountMinor.toString() } as object,
        entries: {
          create: [
            {
              account: 'CUSTOMER_WALLET',
              direction: input.direction,
              amountMinor: input.amountMinor,
              walletId: wallet.id,
              userId: input.userId,
              resellerId: input.resellerId ?? null,
            },
            {
              account: input.counterAccount,
              direction: input.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT',
              amountMinor: input.amountMinor,
              userId: input.userId,
              resellerId: input.resellerId ?? null,
            },
          ],
        },
      },
    });
    const updated = await tx.wallet.update({
      where: { id: wallet.id },
      data: { balanceMinor: next, balanceUsd: minorToUsdString(next) },
    });
    const transaction = await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        userId: input.userId,
        type: input.type,
        amountMinor: input.amountMinor,
        amountUsd: minorToUsdString(input.amountMinor),
        balanceAfterMinor: next,
        balanceAfterUsd: minorToUsdString(next),
        description: input.description,
        reference: input.reference ?? null,
        txRef: input.txRef,
        ledgerTransactionId: ledger.id,
        createdById: input.createdById ?? null,
      },
    });
    return { duplicate: false as const, transaction, balanceMinor: updated.balanceMinor };
  };
  if (input.db) return run(input.db);
  return prisma.$transaction(run);
}

/** Ensures the ledger sum for a wallet equals its stored balance. */
export async function reconcileWallet(userId: string, db: Db = prisma) {
  const wallet = await db.wallet.findUnique({ where: { userId } });
  if (!wallet) return { ok: true, balanceMinor: 0n, ledgerMinor: 0n, differenceMinor: 0n };
  const entries = await db.ledgerEntry.findMany({ where: { walletId: wallet.id, account: 'CUSTOMER_WALLET' }, select: { direction: true, amountMinor: true } });
  let ledgerMinor = 0n;
  for (const entry of entries) ledgerMinor += entry.direction === 'CREDIT' ? entry.amountMinor : -entry.amountMinor;
  return {
    ok: ledgerMinor === wallet.balanceMinor,
    balanceMinor: wallet.balanceMinor,
    ledgerMinor,
    differenceMinor: wallet.balanceMinor - ledgerMinor,
  };
}

export async function reconcileAllWallets() {
  const wallets = await prisma.wallet.findMany({ select: { userId: true } });
  const mismatches: { userId: string; balanceMinor: string; ledgerMinor: string; differenceMinor: string }[] = [];
  for (const wallet of wallets) {
    const result = await reconcileWallet(wallet.userId);
    if (!result.ok) {
      mismatches.push({
        userId: wallet.userId,
        balanceMinor: result.balanceMinor.toString(),
        ledgerMinor: result.ledgerMinor.toString(),
        differenceMinor: result.differenceMinor.toString(),
      });
    }
  }
  return { checked: wallets.length, mismatches };
}

export async function getWalletSummary(userId: string) {
  const [wallet, recent, withdrawals, reconciliation] = await Promise.all([
    prisma.wallet.upsert({ where: { userId }, create: { userId }, update: {} }),
    prisma.walletTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10 }),
    prisma.walletWithdrawal.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10 }),
    reconcileWallet(userId, prisma),
  ]);
  return {
    balanceMinor: wallet.balanceMinor.toString(),
    balanceUsd: minorToNumber(wallet.balanceMinor),
    currency: 'USD',
    recentTransactions: recent.map(serializeWalletTransaction),
    withdrawals: withdrawals.map(serializeWithdrawal),
    reconciliation: {
      ok: reconciliation.ok,
      ledgerMinor: reconciliation.ledgerMinor.toString(),
      differenceMinor: reconciliation.differenceMinor.toString(),
    },
  };
}

export async function listWalletTransactions(userId: string, options: { take?: number; skip?: number } = {}) {
  const [rows, total] = await Promise.all([
    prisma.walletTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: Math.min(100, options.take ?? 50), skip: options.skip ?? 0 }),
    prisma.walletTransaction.count({ where: { userId } }),
  ]);
  return { transactions: rows.map(serializeWalletTransaction), total };
}

export function serializeWalletTransaction(tx: {
  id: string; type: string; amountUsd: unknown; amountMinor: bigint; balanceAfterUsd: unknown; balanceAfterMinor: bigint;
  description: string; reference: string | null; txRef?: string | null; createdAt: Date;
}) {
  return {
    id: tx.id,
    type: tx.type,
    amountUsd: Number(tx.amountUsd),
    amountMinor: tx.amountMinor.toString(),
    balanceAfterUsd: Number(tx.balanceAfterUsd),
    balanceAfterMinor: tx.balanceAfterMinor.toString(),
    description: tx.description,
    reference: tx.reference,
    txRef: tx.txRef ?? null,
    createdAt: tx.createdAt,
  };
}

export function serializeWithdrawal(withdrawal: {
  id: string; amountMinor: bigint; amountUsd: unknown; payoutMethod: string; status: string; adminNote: string | null;
  createdAt: Date; updatedAt: Date; processedAt: Date | null; userId?: string; payoutDetailsEncrypted?: string;
}) {
  return {
    id: withdrawal.id,
    userId: withdrawal.userId,
    amountMinor: withdrawal.amountMinor.toString(),
    amountUsd: Number(withdrawal.amountUsd),
    payoutMethod: withdrawal.payoutMethod,
    status: withdrawal.status,
    adminNote: withdrawal.adminNote,
    createdAt: withdrawal.createdAt,
    updatedAt: withdrawal.updatedAt,
    processedAt: withdrawal.processedAt,
    ...(withdrawal.payoutDetailsEncrypted ? { payoutDetails: revealWithdrawalDetails(withdrawal.payoutDetailsEncrypted) } : {}),
  };
}

function revealWithdrawalDetails(encrypted: string): unknown {
  try {
    return JSON.parse(decryptSecret(encrypted));
  } catch {
    return null;
  }
}

/** Customer requests a withdrawal. Funds are held immediately with a ledger debit. */
export async function requestWithdrawal(input: {
  userId: string;
  amountUsd: number;
  payoutMethod: string;
  payoutDetails: Record<string, string>;
  ip?: string | null;
}) {
  const config = await getWalletConfig();
  if (!config.withdrawalsEnabled) throw new WalletError('Wallet withdrawals are not enabled. Contact support.', 403);
  const amountMinor = usdToMinor(input.amountUsd);
  if (amountMinor <= 0n) throw new WalletError('Enter a valid withdrawal amount.');
  if (amountMinor < usdToMinor(config.minWithdrawalUsd)) throw new WalletError(`Minimum withdrawal is $${config.minWithdrawalUsd.toFixed(2)}.`);
  if (input.payoutMethod.trim().length < 2) throw new WalletError('Choose a payout method.');
  const details = Object.fromEntries(Object.entries(input.payoutDetails).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 300)]));
  if (!Object.values(details).some((v) => v.length > 0)) throw new WalletError('Enter payout details.');

  return prisma.$transaction(async (tx) => {
    const withdrawal = await tx.walletWithdrawal.create({
      data: {
        userId: input.userId,
        amountMinor,
        amountUsd: minorToUsdString(amountMinor),
        payoutMethod: input.payoutMethod.trim().slice(0, 40),
        payoutDetailsEncrypted: encryptSecret(JSON.stringify(details)),
        status: 'PENDING',
      },
    });
    const result = await postWalletMovement({
      userId: input.userId,
      amountMinor,
      direction: 'DEBIT',
      type: 'WITHDRAWAL',
      description: `Withdrawal request (${input.payoutMethod.trim()})`,
      txRef: `withdrawal:${withdrawal.id}`,
      counterAccount: 'WITHDRAWAL_CLEARING',
      reference: withdrawal.id,
      metadata: { withdrawalId: withdrawal.id },
      db: tx,
    });
    return { withdrawal: serializeWithdrawal(withdrawal), balanceMinor: result.balanceMinor.toString(), balanceUsd: minorToNumber(result.balanceMinor) };
  });
}

/** Admin processes a withdrawal: approve (processing), mark paid, or reject (refunds the hold). */
export async function processWithdrawal(input: {
  withdrawalId: string;
  action: 'approve' | 'reject' | 'mark-paid';
  adminId: string;
  adminNote?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "WalletWithdrawal" WHERE id = ${input.withdrawalId} FOR UPDATE`;
    const withdrawal = await tx.walletWithdrawal.findUnique({ where: { id: input.withdrawalId } });
    if (!withdrawal) throw new WalletError('Withdrawal not found.', 404);
    if (input.action === 'approve') {
      if (withdrawal.status !== 'PENDING') throw new WalletError(`Only pending withdrawals can be approved (current: ${withdrawal.status}).`, 409);
      const updated = await tx.walletWithdrawal.update({ where: { id: withdrawal.id }, data: { status: 'APPROVED', processedById: input.adminId, processedAt: new Date(), adminNote: input.adminNote ?? withdrawal.adminNote } });
      return { withdrawal: serializeWithdrawal(updated), refunded: false };
    }
    if (input.action === 'mark-paid') {
      if (!['APPROVED', 'PENDING'].includes(withdrawal.status)) throw new WalletError(`This withdrawal cannot be marked paid (current: ${withdrawal.status}).`, 409);
      const updated = await tx.walletWithdrawal.update({ where: { id: withdrawal.id }, data: { status: 'PAID', processedById: input.adminId, processedAt: new Date(), adminNote: input.adminNote ?? withdrawal.adminNote } });
      return { withdrawal: serializeWithdrawal(updated), refunded: false };
    }
    if (withdrawal.status === 'REJECTED') return { withdrawal: serializeWithdrawal(withdrawal), refunded: false };
    if (withdrawal.status === 'PAID') throw new WalletError('Paid withdrawals cannot be rejected.', 409);
    await postWalletMovement({
      userId: withdrawal.userId,
      amountMinor: withdrawal.amountMinor,
      direction: 'CREDIT',
      type: 'WITHDRAWAL_REFUND',
      description: `Withdrawal rejected and refunded${input.adminNote ? `: ${input.adminNote}` : ''}`,
      txRef: `withdrawal-refund:${withdrawal.id}`,
      counterAccount: 'WITHDRAWAL_CLEARING',
      reference: withdrawal.id,
      createdById: input.adminId,
      db: tx,
    });
    const updated = await tx.walletWithdrawal.update({ where: { id: withdrawal.id }, data: { status: 'REJECTED', processedById: input.adminId, processedAt: new Date(), adminNote: input.adminNote ?? withdrawal.adminNote } });
    return { withdrawal: serializeWithdrawal(updated), refunded: true };
  });
}

/** Customer-to-customer wallet transfer, only when enabled by admin. Atomic and idempotent. */
export async function transferWallet(input: {
  fromUserId: string;
  toEmail?: string | null;
  toUserId?: string | null;
  amountUsd: number;
  note?: string | null;
  idempotencyKey?: string | null;
}) {
  const config = await getWalletConfig();
  if (!config.transfersEnabled) throw new WalletError('Wallet transfers are disabled.', 403);
  const amountMinor = usdToMinor(input.amountUsd);
  if (amountMinor <= 0n) throw new WalletError('Enter a valid transfer amount.');
  if (amountMinor > usdToMinor(100000)) throw new WalletError('Transfer amount is too large.');
  const recipient = input.toUserId
    ? await prisma.user.findUnique({ where: { id: input.toUserId } })
    : input.toEmail
      ? await prisma.user.findUnique({ where: { email: input.toEmail.trim().toLowerCase() } })
      : null;
  if (!recipient || recipient.status !== 'ACTIVE') throw new WalletError('Recipient account was not found or is not active.', 404);
  if (recipient.id === input.fromUserId) throw new WalletError('You cannot transfer funds to yourself.');
  const key = input.idempotencyKey?.trim().slice(0, 80) || newReference('trf');
  const txRef = `transfer:${input.fromUserId}:${key}`;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.ledgerTransaction.findUnique({ where: { reference: txRef } });
    if (existing) {
      const entries = await tx.ledgerEntry.findMany({ where: { transactionId: existing.id, account: 'CUSTOMER_WALLET' } });
      return { duplicate: true, ledgerId: existing.id, entries };
    }
    const walletIds = [input.fromUserId, recipient.id].sort();
    for (const userId of walletIds) {
      await tx.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
    }
    // Lock both wallets in a deterministic order to avoid deadlocks and race conditions.
    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" IN (${walletIds[0]}, ${walletIds[1]}) ORDER BY "userId" FOR UPDATE`;
    const [fromWallet, toWallet] = await Promise.all([
      tx.wallet.findUniqueOrThrow({ where: { userId: input.fromUserId } }),
      tx.wallet.findUniqueOrThrow({ where: { userId: recipient.id } }),
    ]);
    if (fromWallet.balanceMinor < amountMinor) throw new WalletError('Insufficient wallet balance.', 402);
    const fromNext = fromWallet.balanceMinor - amountMinor;
    const toNext = toWallet.balanceMinor + amountMinor;
    const note = input.note?.trim().slice(0, 200) || 'Wallet transfer';
    const ledger = await tx.ledgerTransaction.create({
      data: {
        reference: txRef,
        type: 'TRANSFER',
        description: note,
        metadata: { fromUserId: input.fromUserId, toUserId: recipient.id, amountMinor: amountMinor.toString() } as object,
        entries: {
          create: [
            { account: 'CUSTOMER_WALLET', direction: 'DEBIT', amountMinor, walletId: fromWallet.id, userId: input.fromUserId },
            { account: 'CUSTOMER_WALLET', direction: 'CREDIT', amountMinor, walletId: toWallet.id, userId: recipient.id },
          ],
        },
      },
    });
    await tx.wallet.update({ where: { id: fromWallet.id }, data: { balanceMinor: fromNext, balanceUsd: minorToUsdString(fromNext) } });
    await tx.wallet.update({ where: { id: toWallet.id }, data: { balanceMinor: toNext, balanceUsd: minorToUsdString(toNext) } });
    await tx.walletTransaction.create({
      data: {
        walletId: fromWallet.id, userId: input.fromUserId, type: 'TRANSFER_OUT', amountMinor, amountUsd: minorToUsdString(amountMinor),
        balanceAfterMinor: fromNext, balanceAfterUsd: minorToUsdString(fromNext), description: `${note} to ${recipient.email}`,
        reference: recipient.id, txRef: `${txRef}:out`, ledgerTransactionId: ledger.id,
      },
    });
    await tx.walletTransaction.create({
      data: {
        walletId: toWallet.id, userId: recipient.id, type: 'TRANSFER_IN', amountMinor, amountUsd: minorToUsdString(amountMinor),
        balanceAfterMinor: toNext, balanceAfterUsd: minorToUsdString(toNext), description: `${note} from ${fromWallet.userId === input.fromUserId ? 'another customer' : 'customer'}`,
        reference: input.fromUserId, txRef: `${txRef}:in`, ledgerTransactionId: ledger.id,
      },
    });
    return { duplicate: false, ledgerId: ledger.id, fromBalanceMinor: fromNext, toBalanceMinor: toNext, recipientId: recipient.id };
  });
  if (result.duplicate) {
    return { duplicate: true as const, ledgerTransactionId: result.ledgerId, amountUsd: minorToNumber(amountMinor), reference: txRef };
  }
  return {
    duplicate: false as const,
    ledgerTransactionId: result.ledgerId,
    amountUsd: minorToNumber(amountMinor),
    reference: txRef,
    balanceUsd: minorToNumber(result.fromBalanceMinor ?? 0n),
    recipientId: result.recipientId ?? null,
  };
}

/** Marks a withdrawal's currency record for admin listing; payout details are only decrypted for admins. */
export async function adminAdjustWallet(input: {
  userId: string;
  amountUsd: number;
  description: string;
  adminId: string;
}) {
  const amountMinor = usdToMinor(input.amountUsd);
  if (amountMinor === 0n) throw new WalletError('Amount cannot be zero.');
  const direction: LedgerDirection = amountMinor > 0n ? 'CREDIT' : 'DEBIT';
  const abs = amountMinor > 0n ? amountMinor : -amountMinor;
  // Use a unique reference per admin adjustment so each one is posted exactly once.
  return postWalletMovement({
    userId: input.userId,
    amountMinor: abs,
    direction,
    type: 'ADJUSTMENT',
    description: input.description,
    txRef: newReference('adj'),
    counterAccount: 'ADJUSTMENT',
    reference: 'admin-adjustment',
    createdById: input.adminId,
    metadata: { adminId: input.adminId },
  });
}
