import 'server-only';
import crypto from 'node:crypto';
import type { RefundMethod } from '@prisma/client';
import { prisma } from './prisma';
import { minorToUsdString, postWalletMovement, usdToMinor, WalletError } from './wallet';

export class RefundError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'RefundError';
    this.status = status;
  }
}

const REFUNDABLE_ORDER_STATUSES = ['PAID', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'PROVISIONING_FAILED'];

export function generateRefundNumber(): string {
  const now = new Date();
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `RF-${y}${m}${d}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/** Returns how much of an order can still be refunded in USD. */
export async function refundableAmountUsd(orderId: string, excludeRefundId?: string): Promise<number> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { baseTotalUsd: true, status: true } });
  if (!order) return 0;
  const approved = await prisma.refundRequest.aggregate({
    where: { orderId, status: 'APPROVED', ...(excludeRefundId ? { id: { not: excludeRefundId } } : {}) },
    _sum: { amountUsd: true },
  });
  const captured = Number(order.baseTotalUsd);
  const already = Number(approved._sum.amountUsd ?? 0);
  return Math.max(0, Math.round((captured - already) * 100) / 100);
}

/** Customer creates a refund request for one of their paid orders. No money moves until an admin approves. */
export async function createRefundRequest(input: {
  userId: string;
  orderId: string;
  reason: string;
  amountUsd?: number | null;
  ip?: string | null;
}) {
  const reason = input.reason.trim();
  if (reason.length < 5) throw new RefundError('Describe the reason for the refund in at least 5 characters.', 422);
  const order = await prisma.order.findFirst({ where: { id: input.orderId, userId: input.userId }, include: { payments: { where: { status: 'SUCCESS' }, take: 1 } } });
  if (!order) throw new RefundError('Order not found.', 404);
  if (!REFUNDABLE_ORDER_STATUSES.includes(order.status)) {
    throw new RefundError('This order is not eligible for a refund request.', 409);
  }
  const existingPending = await prisma.refundRequest.findFirst({ where: { orderId: order.id, status: 'PENDING' } });
  if (existingPending) throw new RefundError('This order already has a refund request waiting for review.', 409);
  const remaining = await refundableAmountUsd(order.id);
  if (remaining <= 0) throw new RefundError('This order has no refundable amount left.', 409);
  const requested = input.amountUsd === undefined || input.amountUsd === null ? remaining : Math.round(input.amountUsd * 100) / 100;
  if (!Number.isFinite(requested) || requested <= 0) throw new RefundError('Enter a valid refund amount.', 422);
  if (requested > remaining + 0.0001) throw new RefundError(`The refund cannot be more than $${remaining.toFixed(2)} USD.`, 422);
  const amountMinor = usdToMinor(requested);
  const refund = await prisma.refundRequest.create({
    data: {
      refundNumber: generateRefundNumber(),
      userId: input.userId,
      orderId: order.id,
      paymentId: order.payments[0]?.id ?? null,
      amountMinor,
      amountUsd: minorToUsdString(amountMinor),
      currency: 'USD',
      reason,
      status: 'PENDING',
      method: 'WALLET',
    },
  });
  return {
    id: refund.id,
    refundNumber: refund.refundNumber,
    orderNumber: order.orderNumber,
    amountUsd: Number(refund.amountUsd),
    status: refund.status,
    ip: input.ip ?? null,
  };
}

/**
 * Admin approves a partial or full refund, or rejects it.
 * Approving credits the customer wallet through the double-entry ledger inside one locked transaction.
 * The approved sum can never exceed the order's captured USD base total.
 */
export async function processRefundRequest(input: {
  refundId: string;
  action: 'approve' | 'reject';
  adminId: string;
  adminEmail?: string | null;
  amountUsd?: number | null;
  method?: RefundMethod | null;
  adminNote?: string | null;
}) {
  const note = input.adminNote?.trim().slice(0, 500) || null;
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "RefundRequest" WHERE id = ${input.refundId} FOR UPDATE`;
    const refund = await tx.refundRequest.findUnique({ where: { id: input.refundId }, include: { order: true, user: { select: { id: true, name: true, email: true } } } });
    if (!refund) throw new RefundError('Refund request not found.', 404);
    if (refund.status !== 'PENDING') throw new RefundError(`This refund request is already ${refund.status.toLowerCase()}.`, 409);

    if (input.action === 'reject') {
      if (!note || note.length < 3) throw new RefundError('Add a short reason when rejecting a refund.', 422);
      const updated = await tx.refundRequest.update({
        where: { id: refund.id },
        data: { status: 'REJECTED', adminNote: note, processedById: input.adminId, processedAt: new Date() },
      });
      return { refund: updated, approvedUsd: 0, orderNumber: refund.order.orderNumber, user: refund.user, full: false };
    }

    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${refund.orderId} FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: refund.orderId } });
    if (!REFUNDABLE_ORDER_STATUSES.includes(order.status)) {
      throw new RefundError('This order is no longer eligible for a refund.', 409);
    }
    const approvedAgg = await tx.refundRequest.aggregate({
      where: { orderId: order.id, status: 'APPROVED', id: { not: refund.id } },
      _sum: { amountUsd: true },
    });
    const capturedMinor = usdToMinor(order.baseTotalUsd);
    const alreadyMinor = approvedAgg._sum.amountUsd ? usdToMinor(approvedAgg._sum.amountUsd) : 0n;
    const remainingMinor = capturedMinor > alreadyMinor ? capturedMinor - alreadyMinor : 0n;
    if (remainingMinor <= 0n) throw new RefundError('This order has no refundable amount left.', 409);

    const requestedMinor = refund.amountMinor;
    const approvedMinor = input.amountUsd === undefined || input.amountUsd === null ? requestedMinor : usdToMinor(Math.round(input.amountUsd * 100) / 100);
    if (approvedMinor <= 0n) throw new RefundError('Approved amount must be greater than zero.', 422);
    if (approvedMinor > requestedMinor) throw new RefundError('Approved amount cannot exceed the requested amount.', 422);
    if (approvedMinor > remainingMinor) throw new RefundError(`Approved amount cannot exceed the remaining refundable balance of $${(Number(remainingMinor) / 100).toFixed(2)} USD.`, 422);

    const method: RefundMethod = input.method ?? refund.method;
    if (method === 'ORIGINAL') {
      const nonWallet = await tx.payment.findFirst({ where: { orderId: order.id, status: 'SUCCESS', gateway: { not: 'wallet' } }, select: { id: true } });
      if (nonWallet) throw new RefundError('Original payment refunds are not supported by the configured gateway yet. Use a wallet refund, or process the gateway refund manually and record it as wallet refund with a note.', 422);
    }

    const legacyTxRef = `refund:${order.id}`;
    const existingLegacy = await tx.walletTransaction.findUnique({ where: { txRef: legacyTxRef } });
    const txRef = existingLegacy ? `refundreq:${refund.id}` : approvedMinor === capturedMinor ? legacyTxRef : `refundreq:${refund.id}`;
    const description = `Refund for order ${order.orderNumber}${note ? ` — ${note}` : ''}${input.adminEmail ? ` (processed by ${input.adminEmail})` : ''}`;
    try {
      await postWalletMovement({
        userId: order.userId,
        amountMinor: approvedMinor,
        direction: 'CREDIT',
        type: 'REFUND',
        description,
        txRef,
        counterAccount: 'REFUND_EXPENSE',
        reference: refund.refundNumber,
        createdById: input.adminId,
        metadata: { orderId: order.id, orderNumber: order.orderNumber, refundRequestId: refund.id, refundNumber: refund.refundNumber },
        db: tx,
      });
    } catch (error) {
      if (error instanceof WalletError) throw new RefundError(error.message, error.status);
      throw error;
    }

    const totalApprovedMinor = alreadyMinor + approvedMinor;
    const full = totalApprovedMinor >= capturedMinor;
    if (full) {
      await tx.order.update({ where: { id: order.id }, data: { status: 'REFUNDED' } });
      await tx.payment.updateMany({ where: { orderId: order.id, status: 'SUCCESS' }, data: { status: 'REFUNDED', failureReason: 'Refunded to wallet by administrator.' } });
      await tx.invoice.updateMany({ where: { orderId: order.id }, data: { status: 'REFUNDED' } });
      await tx.hostingService.updateMany({ where: { orderId: order.id, status: { notIn: ['TERMINATED'] } }, data: { status: 'CANCELLED', cancellationRequestedAt: new Date() } });
      await tx.backgroundJob.updateMany({ where: { type: 'PROVISION_ORDER', status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'FAILED', error: 'Order refunded.' } });
    }
    // Only record the approved amount actually paid out on this request.
    const updated = await tx.refundRequest.update({
      where: { id: refund.id },
      data: {
        status: 'APPROVED',
        amountMinor: approvedMinor,
        amountUsd: minorToUsdString(approvedMinor),
        method,
        adminNote: note,
        processedById: input.adminId,
        processedAt: new Date(),
        ledgerReference: txRef,
      },
    });
    return { refund: updated, approvedUsd: Number(approvedMinor) / 100, orderNumber: order.orderNumber, user: refund.user, full, orderId: order.id };
  });

  return {
    id: result.refund.id,
    refundNumber: result.refund.refundNumber,
    status: result.refund.status,
    approvedUsd: result.approvedUsd,
    orderNumber: result.orderNumber,
    userId: result.user.id,
    userEmail: result.user.email,
    userName: result.user.name,
    full: result.full,
    orderId: result.orderId,
  };
}
