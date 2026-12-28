import 'server-only';
import type { LedgerDirection } from '@prisma/client';
import { prisma } from './prisma';
import { audit } from './http';
import { minorToNumber, postWalletMovement, usdToMinor, WalletError } from './wallet';
import { balanceAdjustSchema } from './soulixer-validation';

/**
 * Plan for an admin balance change. Pure function so the ledger rules can be unit tested
 * without a database. The change is always applied through postWalletMovement (double-entry ledger).
 */
export interface BalanceAdjustmentPlan {
  direction: LedgerDirection;
  amountMinor: bigint;
  amountUsd: number;
  description: string;
  txRef: string;
}

export function buildAdjustmentTxRef(adminId: string, idempotencyKey: string): string {
  return `soulixer-adjust:${adminId}:${idempotencyKey}`;
}

export function planBalanceAdjustment(input: { adminId: string; userId: string; amountUsd: number; reason: string; idempotencyKey: string }): BalanceAdjustmentPlan {
  const parsed = balanceAdjustSchema.safeParse({ userId: input.userId, amountUsd: input.amountUsd, reason: input.reason, idempotencyKey: input.idempotencyKey });
  if (!parsed.success) throw new WalletError(parsed.error.issues[0]?.message ?? 'Check the balance adjustment values.', 422);
  const amountMinor = usdToMinor(parsed.data.amountUsd);
  if (amountMinor === 0n) throw new WalletError('Amount cannot be zero.', 422);
  const direction: LedgerDirection = amountMinor > 0n ? 'CREDIT' : 'DEBIT';
  const abs = amountMinor > 0n ? amountMinor : -amountMinor;
  return {
    direction,
    amountMinor: abs,
    amountUsd: minorToNumber(amountMinor),
    description: `Admin ${direction === 'CREDIT' ? 'credit' : 'debit'}: ${parsed.data.reason}`,
    txRef: buildAdjustmentTxRef(input.adminId, parsed.data.idempotencyKey),
  };
}

export interface AdjustBalanceResult {
  duplicate: boolean;
  balanceMinor: string;
  balanceUsd: number;
  transactionId: string;
  txRef: string;
}

/**
 * Adds or removes customer wallet balance through the wallet ledger.
 * The same admin plus idempotencyKey returns the original movement and never applies it twice.
 * Removing more than the current balance is rejected (no negative wallet).
 */
export async function adjustCustomerBalance(input: { adminId: string; userId: string; amountUsd: number; reason: string; idempotencyKey: string }): Promise<AdjustBalanceResult> {
  const plan = planBalanceAdjustment(input);
  const movement = await postWalletMovement({
    userId: input.userId,
    amountMinor: plan.amountMinor,
    direction: plan.direction,
    type: 'ADJUSTMENT',
    description: plan.description,
    txRef: plan.txRef,
    counterAccount: 'ADJUSTMENT',
    reference: 'soulixer-admin-adjustment',
    createdById: input.adminId,
    metadata: { adminId: input.adminId, reason: input.reason, source: 'soulixer-admin' },
  });
  return {
    duplicate: movement.duplicate,
    balanceMinor: movement.balanceMinor.toString(),
    balanceUsd: minorToNumber(movement.balanceMinor),
    transactionId: movement.transaction.id,
    txRef: plan.txRef,
  };
}

/** Suspends or reactivates a Swappy customer account. Mirrors the existing admin customer status rules. */
export async function setCustomerStatus(input: { adminId: string; adminRoleKey: string; targetUserId: string; action: 'suspend' | 'unsuspend'; reason?: string | null; ip?: string | null }) {
  if (input.targetUserId === input.adminId) throw new WalletError('You cannot change the status of your own account.', 409);
  const target = await prisma.user.findUnique({ where: { id: input.targetUserId }, include: { role: true } });
  if (!target) throw new WalletError('Customer not found.', 404);
  if (target.role.key === 'SUPER_ADMIN') throw new WalletError('Super Admin accounts cannot be suspended.', 409);
  const status = input.action === 'suspend' ? 'SUSPENDED' : 'ACTIVE';
  await prisma.$transaction([
    prisma.user.update({ where: { id: target.id }, data: { status } }),
    ...(status === 'SUSPENDED' ? [prisma.session.deleteMany({ where: { userId: target.id } })] : []),
  ]);
  await audit({
    userId: input.adminId,
    action: `soulixer.customer_${input.action}`,
    entity: 'User',
    entityId: target.id,
    metadata: { result: 'success', status, reason: input.reason ?? null },
    ip: input.ip ?? null,
  });
  return { userId: target.id, status };
}

/** Records a customer request for a Soulixer service. */
export async function createServiceRequest(input: { userId: string; serviceName: string; note?: string | null; ip?: string | null }) {
  const request = await prisma.soulixerOrderRequest.create({
    data: { userId: input.userId, serviceName: input.serviceName, note: input.note?.trim() || null },
  });
  await audit({ userId: input.userId, action: 'soulixer.request_created', entity: 'SoulixerOrderRequest', entityId: request.id, metadata: { serviceName: request.serviceName }, ip: input.ip ?? null });
  return request;
}

/** Admin accepts or denies a pending service request. */
export async function decideServiceRequest(input: { adminId: string; requestId: string; decision: 'accept' | 'deny'; note?: string | null; ip?: string | null }) {
  const existing = await prisma.soulixerOrderRequest.findUnique({ where: { id: input.requestId } });
  if (!existing) throw new WalletError('Order request not found.', 404);
  if (existing.status !== 'PENDING') {
    if (existing.status === (input.decision === 'accept' ? 'ACCEPTED' : 'DENIED')) {
      return { request: existing, duplicate: true };
    }
    throw new WalletError('This order request was already reviewed.', 409);
  }
  const status = input.decision === 'accept' ? 'ACCEPTED' : 'DENIED';
  const updated = await prisma.soulixerOrderRequest.update({
    where: { id: existing.id },
    data: { status, reviewedById: input.adminId, reviewedAt: new Date(), decisionNote: input.note?.trim() || null },
  });
  await audit({ userId: input.adminId, action: `soulixer.order_request_${input.decision}`, entity: 'SoulixerOrderRequest', entityId: existing.id, metadata: { result: 'success', status }, ip: input.ip ?? null });
  return { request: updated, duplicate: false };
}
