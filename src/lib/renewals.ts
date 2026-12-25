import 'server-only';
import { prisma } from './prisma';
import { getEffectiveRate } from './currency';
import { BILLING_CYCLES, type BillingCycleCode } from './constants';
import { addCycleDuration, roundMoney } from './format';
import { generateInvoiceNumber } from './orders';
import { notify, notifyStaff } from './notifications';
import { unsuspendHostingService } from './provisioning/pterodactyl';
import { getWalletConfig, minorToNumber, postWalletMovement, usdToMinor, WalletError } from './wallet';

export class RenewalError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'RenewalError';
    this.status = status;
  }
}

export type RenewalResult = {
  invoiceNumber: string;
  invoiceId: string;
  amountUsd: number;
  nextDueAt: string;
  warning?: string;
  alreadyProcessed?: boolean;
};

function cycleOf(service: { billingCycle: string; configuration: unknown; price: unknown; orderId?: string | null }): BillingCycleCode {
  const config = (service.configuration ?? {}) as Record<string, unknown>;
  const fromConfig = typeof config.billingCycle === 'string' ? config.billingCycle : null;
  const candidate = fromConfig ?? service.billingCycle;
  return (candidate in BILLING_CYCLES ? candidate : 'MONTHLY') as BillingCycleCode;
}

/** Computes the pre-tax renewal price in USD for a service. */
export async function computeRenewalUsd(service: {
  billingCycle: string;
  configuration: unknown;
  price: unknown;
  currency: string;
  orderId?: string | null;
}, db: Pick<typeof prisma, 'order'> = prisma): Promise<number> {
  const config = (service.configuration ?? {}) as Record<string, unknown>;
  let renewalUsd = Number(config.renewalBaseUsd ?? 0);
  if (Number.isFinite(renewalUsd) && renewalUsd > 0) return roundMoney(renewalUsd);
  const cycle = cycleOf(service);
  const meta = BILLING_CYCLES[cycle];
  const order = service.orderId ? await db.order.findUnique({ where: { id: service.orderId } }) : null;
  const exchange = order ? Number(order.exchangeRate) : 1;
  if (order) {
    // Prefer stored base order value (pre-tax), prorated only if the cycle is not a standard calendar cycle.
    const base = Number(order.baseTotalUsd) - Number(order.baseTaxUsd);
    if (Number.isFinite(base) && base > 0) return roundMoney(base);
  }
  const priceUsd = Number(service.price) / Math.max(exchange, 0.0001);
  if (Number.isFinite(priceUsd) && priceUsd > 0) return roundMoney(priceUsd);
  if (!Number.isFinite(meta?.months ?? NaN)) throw new RenewalError('Renewal pricing is unavailable for this service. Contact support.', 409);
  return 0;
}

/**
 * Renews a service from the customer's USD wallet in one transaction.
 * Uses minor-unit ledger entries and a unique idempotency key per (service, dueAt), so a retry
 * or concurrent call can never charge the same renewal period twice.
 */
export async function renewServiceWithWallet(input: {
  userId: string;
  serviceId: string;
  gateway?: 'wallet' | 'auto_wallet';
  /** Admin/system-initiated renewal (skips ownership check when actor is staff). */
  allowAnyUser?: boolean;
}): Promise<RenewalResult> {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "HostingService" WHERE id = ${input.serviceId} FOR UPDATE`;
    const service = await tx.hostingService.findUnique({
      where: { id: input.serviceId },
      include: { pterodactylMapping: true, user: true },
    });
    if (!service || (!input.allowAnyUser && service.userId !== input.userId)) throw new RenewalError('Service not found.', 404);
    if (['CANCELLED', 'TERMINATED'].includes(service.status)) throw new RenewalError('This service is cancelled and cannot be renewed.', 409);
    if (!service.nextDueAt) throw new RenewalError('This service is not active yet. Renewals open after provisioning.', 409);
    if (service.cancellationRequestedAt) throw new RenewalError('A cancellation request is open for this service. Contact support to withdraw it before renewing.', 409);

    const dueAt = service.nextDueAt;
    const idempotencyKey = `renew:${service.id}:${dueAt.toISOString()}`;
    const existingRenewal = await tx.renewal.findUnique({ where: { idempotencyKey }, include: { invoice: true } });
    if (existingRenewal && existingRenewal.status === 'PAID' && existingRenewal.invoice) {
      return {
        serviceId: service.id,
        serviceName: service.name,
        invoice: existingRenewal.invoice,
        invoiceNumber: existingRenewal.invoice.invoiceNumber,
        renewalUsd: Number(existingRenewal.amountUsd),
        nextDueAt: service.nextDueAt,
        previousStatus: service.status,
        hasMapping: Boolean(service.pterodactylMapping),
        alreadyProcessed: true,
      };
    }

    const renewalUsd = await computeRenewalUsd(service, tx);
    if (!Number.isFinite(renewalUsd) || renewalUsd <= 0) throw new RenewalError('Renewal pricing is unavailable for this service. Contact support.', 409);

    const cycle = cycleOf(service);
    const meta = BILLING_CYCLES[cycle];
    const rate = await getEffectiveRate(service.currency as 'USD');
    const total = roundMoney(renewalUsd * rate);
    const invoiceNumber = generateInvoiceNumber();
    const nextDueAt = addCycleDuration(new Date(Math.max(Date.now(), dueAt.getTime())), cycle);

    try {
      await postWalletMovement({
        userId: service.userId,
        amountMinor: usdToMinor(renewalUsd),
        direction: 'DEBIT',
        type: 'DEBIT',
        description: `Renewal ${invoiceNumber} · ${service.name}`,
        txRef: `renewal:${service.id}:${dueAt.toISOString()}`,
        counterAccount: 'ORDER_REVENUE',
        reference: invoiceNumber,
        metadata: { serviceId: service.id, dueAt: dueAt.toISOString() },
        db: tx,
      });
    } catch (error) {
      if (error instanceof WalletError && error.status === 402) {
        throw new RenewalError('Insufficient wallet balance. Top up your wallet or contact billing to pay by UPI or crypto.', 400);
      }
      throw error;
    }

    const invoice = await tx.invoice.upsert({
      where: { invoiceNumber },
      create: {
        invoiceNumber,
        userId: service.userId,
        status: 'PAID',
        currency: service.currency,
        subtotal: total,
        discount: 0,
        tax: 0,
        total,
        exchangeRate: rate,
        baseTotalUsd: renewalUsd,
        lineItems: [
          {
            label: `Renewal — ${service.name}`,
            detail: meta.label,
            baseUsd: renewalUsd,
            amount: total,
          },
        ] as unknown as object,
        dueAt,
        paidAt: new Date(),
        notes: `Wallet renewal for service ${service.id}`,
      },
      update: {},
    });
    const renewal = existingRenewal
      ? await tx.renewal.update({
          where: { id: existingRenewal.id },
          data: { invoiceId: invoice.id, status: 'PAID', paidAt: new Date(), amountUsd: renewalUsd, gateway: input.gateway ?? 'wallet' },
        })
      : await tx.renewal.create({
          data: {
            serviceId: service.id,
            userId: service.userId,
            invoiceId: invoice.id,
            dueAt,
            amountUsd: renewalUsd,
            status: 'PAID',
            paidAt: new Date(),
            idempotencyKey,
            gateway: input.gateway ?? 'wallet',
          },
        });
    void renewal;
    await tx.hostingService.update({
      where: { id: service.id },
      data: {
        nextDueAt,
        cancellationRequestedAt: null,
        ...(service.status === 'SUSPENDED' || service.status === 'EXPIRED' ? { status: service.pterodactylMapping ? service.status : 'ACTIVE' } : {}),
      },
    });
    await notify(
      service.userId,
      {
        title: 'Service renewed',
        body: `${service.name} was renewed until ${nextDueAt.toLocaleDateString('en-GB')}. Invoice ${invoiceNumber} is paid.`,
        type: 'SUCCESS',
        link: '/dashboard/invoices',
      },
      tx
    );
    return { serviceId: service.id, serviceName: service.name, invoice, invoiceNumber, renewalUsd, nextDueAt, previousStatus: service.status, hasMapping: Boolean(service.pterodactylMapping), alreadyProcessed: false };
  });

  let warning: string | undefined;
  if (result.hasMapping && ['SUSPENDED', 'EXPIRED'].includes(result.previousStatus)) {
    try {
      await unsuspendHostingService(result.serviceId);
    } catch (error) {
      warning = 'Payment received and the due date was extended, but unsuspending the server on the panel failed. Our team has been notified.';
      await notifyStaff({
        title: 'Renewed server still suspended',
        body: `${result.serviceName} was renewed but could not be unsuspended automatically: ${error instanceof Error ? error.message : 'Unknown error'}`,
        type: 'WARNING',
        link: '/admin/orders',
      });
    }
  }

  return {
    invoiceNumber: result.invoiceNumber,
    invoiceId: result.invoice.id,
    amountUsd: result.renewalUsd,
    nextDueAt: result.nextDueAt.toISOString(),
    warning,
    alreadyProcessed: result.alreadyProcessed,
  };
}

/**
 * Attempts an automatic wallet renewal for a due service.
 * Returns NEEDS_TOPUP when the wallet cannot cover the renewal; the caller applies the grace period.
 */
export async function attemptAutoRenewal(serviceId: string, userId: string): Promise<{ status: 'RENEWED' | 'NEEDS_TOPUP' | 'ALREADY_DONE' | 'SKIPPED'; result?: RenewalResult; amountUsd?: number }> {
  const service = await prisma.hostingService.findUnique({ where: { id: serviceId }, include: { pterodactylMapping: true } });
  if (!service || service.userId !== userId) return { status: 'SKIPPED' };
  if (!['ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(service.status)) return { status: 'SKIPPED' };
  if (!service.nextDueAt || service.cancellationRequestedAt) return { status: 'SKIPPED' };
  const amountUsd = await computeRenewalUsd(service).catch(() => 0);
  if (amountUsd <= 0) return { status: 'SKIPPED' };
  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet || wallet.balanceMinor < usdToMinor(amountUsd)) return { status: 'NEEDS_TOPUP', amountUsd };
  try {
    const result = await renewServiceWithWallet({ userId, serviceId, gateway: 'auto_wallet' });
    return { status: result.alreadyProcessed ? 'ALREADY_DONE' : 'RENEWED', result };
  } catch (error) {
    if (error instanceof RenewalError && error.status === 409) return { status: 'SKIPPED' };
    if (error instanceof RenewalError && error.message.startsWith('Insufficient wallet balance')) return { status: 'NEEDS_TOPUP', amountUsd };
    throw error;
  }
}

export { getWalletConfig, minorToNumber };
