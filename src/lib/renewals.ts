import 'server-only';
import { prisma } from './prisma';
import { getEffectiveRate } from './currency';
import { BILLING_CYCLES, type BillingCycleCode } from './constants';
import { addMonths, roundMoney } from './format';
import { generateInvoiceNumber } from './orders';
import { notify, notifyStaff } from './notifications';
import { unsuspendHostingService } from './provisioning/pterodactyl';

export class RenewalError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'RenewalError';
    this.status = status;
  }
}

type RenewalResult = {
  invoiceNumber: string;
  invoiceId: string;
  amountUsd: number;
  nextDueAt: string;
  warning?: string;
};

/**
 * Renews a service from the customer's USD wallet in a single transaction.
 * An invoice and a paid Renewal record are created, and the next due date is extended.
 */
export async function renewServiceWithWallet(input: { userId: string; serviceId: string }): Promise<RenewalResult> {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "HostingService" WHERE id = ${input.serviceId} FOR UPDATE`;
    const service = await tx.hostingService.findUnique({
      where: { id: input.serviceId },
      include: { pterodactylMapping: true, user: true },
    });
    if (!service || service.userId !== input.userId) throw new RenewalError('Service not found.', 404);
    if (['CANCELLED', 'TERMINATED'].includes(service.status)) throw new RenewalError('This service is cancelled and cannot be renewed.', 409);
    if (!service.nextDueAt) throw new RenewalError('This service is not active yet. Renewals open after provisioning.', 409);
    if (service.cancellationRequestedAt) throw new RenewalError('A cancellation request is open for this service. Contact support to withdraw it before renewing.', 409);

    const config = (service.configuration ?? {}) as Record<string, unknown>;
    let renewalUsd = Number(config.renewalBaseUsd ?? 0);
    if (!Number.isFinite(renewalUsd) || renewalUsd <= 0) {
      // Services created before renewal pricing was stored fall back to the base order value.
      const months = BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.months ?? 1;
      const order = service.orderId ? await tx.order.findUnique({ where: { id: service.orderId } }) : null;
      const exchange = order ? Number(order.exchangeRate) : 1;
      const base = order ? Number(order.baseTotalUsd) - Number(order.baseTaxUsd) : Number(service.price) / Math.max(exchange, 0.0001);
      renewalUsd = roundMoney(base / Math.max(1, months) * months);
    }
    if (!Number.isFinite(renewalUsd) || renewalUsd <= 0) throw new RenewalError('Renewal pricing is unavailable for this service. Contact support.', 409);

    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${input.userId} FOR UPDATE`;
    const wallet = await tx.wallet.findUnique({ where: { userId: input.userId } });
    if (!wallet || Number(wallet.balanceUsd) + 0.0001 < renewalUsd) {
      throw new RenewalError('Insufficient wallet balance. Top up your wallet or contact billing to pay by UPI or crypto.', 400);
    }
    const debited = await tx.wallet.update({ where: { id: wallet.id }, data: { balanceUsd: { decrement: renewalUsd } } });

    const months = BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.months ?? 1;
    const rate = await getEffectiveRate(service.currency as 'USD');
    const total = roundMoney(renewalUsd * rate);
    const invoiceNumber = generateInvoiceNumber();
    const dueAt = service.nextDueAt;
    const nextDueAt = addMonths(new Date(Math.max(Date.now(), dueAt.getTime())), months);

    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        userId: input.userId,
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
            detail: `${BILLING_CYCLES[service.billingCycle as BillingCycleCode]?.label ?? service.billingCycle} · ${months} month${months > 1 ? 's' : ''}`,
            baseUsd: renewalUsd,
            amount: total,
          },
        ] as unknown as object,
        dueAt,
        paidAt: new Date(),
        notes: `Wallet renewal for service ${service.id}`,
      },
    });
    await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        userId: input.userId,
        type: 'DEBIT',
        amountUsd: renewalUsd,
        balanceAfterUsd: debited.balanceUsd,
        description: `Renewal ${invoiceNumber} · ${service.name}`,
        reference: invoiceNumber,
      },
    });
    await tx.renewal.create({
      data: {
        serviceId: service.id,
        userId: input.userId,
        invoiceId: invoice.id,
        dueAt,
        amountUsd: renewalUsd,
        status: 'PAID',
        paidAt: new Date(),
      },
    });
    await tx.hostingService.update({
      where: { id: service.id },
      data: {
        nextDueAt,
        cancellationRequestedAt: null,
        ...(service.status === 'SUSPENDED' || service.status === 'EXPIRED' ? { status: service.pterodactylMapping ? service.status : 'ACTIVE' } : {}),
      },
    });
    await notify(
      input.userId,
      {
        title: 'Service renewed',
        body: `${service.name} was renewed until ${nextDueAt.toLocaleDateString('en-GB')}. Invoice ${invoiceNumber} is paid.`,
        type: 'SUCCESS',
        link: '/dashboard/invoices',
      },
      tx
    );
    return { serviceId: service.id, serviceName: service.name, invoice, invoiceNumber, renewalUsd, nextDueAt, previousStatus: service.status, hasMapping: Boolean(service.pterodactylMapping) };
  });

  let warning: string | undefined;
  if (result.hasMapping && (result.previousStatus === 'SUSPENDED' || result.previousStatus === 'EXPIRED')) {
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
  };
}
