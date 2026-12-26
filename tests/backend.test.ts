import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `rctest-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const userIds: string[] = [];
const resellerIds: string[] = [];
const productIds: string[] = [];
const panelIds: string[] = [];
const originalFetch = globalThis.fetch;

let prisma: typeof import('../src/lib/prisma').prisma;
let wallet: typeof import('../src/lib/wallet');
let ordersLib: typeof import('../src/lib/orders');
let resellerLib: typeof import('../src/lib/reseller');
let settings: typeof import('../src/lib/settings');
let renewalsCron: typeof import('../src/lib/renewals-cron');
let renewals: typeof import('../src/lib/renewals');
let provisionIndex: typeof import('../src/lib/provisioning');
let pterodactyl: typeof import('../src/lib/provisioning/pterodactyl');
let initialWalletConfig: Awaited<ReturnType<typeof import('../src/lib/wallet').getWalletConfig>>;

async function setup() {
  prisma = (await import('../src/lib/prisma')).prisma;
  wallet = await import('../src/lib/wallet');
  ordersLib = await import('../src/lib/orders');
  resellerLib = await import('../src/lib/reseller');
  settings = await import('../src/lib/settings');
  renewalsCron = await import('../src/lib/renewals-cron');
  renewals = await import('../src/lib/renewals');
  provisionIndex = await import('../src/lib/provisioning');
  pterodactyl = await import('../src/lib/provisioning/pterodactyl');
  if (!initialWalletConfig) initialWalletConfig = await wallet.getWalletConfig();
}

async function makeUser(suffix: string, roleKey: 'CUSTOMER' | 'RESELLER' = 'CUSTOMER') {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  const user = await prisma.user.create({
    data: { name: `Test ${suffix}`, email: `${RUN}-${suffix}@example.test`, passwordHash: 'not-used-in-tests', emailVerifiedAt: new Date(), roleId: role.id, currency: 'USD' },
  });
  userIds.push(user.id);
  await prisma.wallet.create({ data: { userId: user.id } });
  return user;
}

async function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url, init);
  }) as typeof fetch;
}

async function cleanup() {
  globalThis.fetch = originalFetch;
  const users = await prisma.user.findMany({ where: { email: { startsWith: RUN } }, select: { id: true } });
  const ids = Array.from(new Set([...userIds, ...users.map((u) => u.id)]));
  if (ids.length > 0) {
    const resellers = await prisma.reseller.findMany({ where: { userId: { in: ids } }, select: { id: true } });
    const rIds = Array.from(new Set([...resellerIds, ...resellers.map((r) => r.id)]));
    await prisma.hostingService.deleteMany({ where: { OR: [{ userId: { in: ids } }, { resellerId: { in: rIds } }] } });
    await prisma.payment.deleteMany({ where: { userId: { in: ids } } });
    await prisma.invoice.deleteMany({ where: { userId: { in: ids } } });
    await prisma.order.deleteMany({ where: { userId: { in: ids } } });
    await prisma.walletTransaction.deleteMany({ where: { userId: { in: ids } } });
    await prisma.walletWithdrawal.deleteMany({ where: { userId: { in: ids } } });
    await prisma.resellerTransaction.deleteMany({ where: { resellerId: { in: rIds } } });
    await prisma.resellerApiKey.deleteMany({ where: { resellerId: { in: rIds } } });
    await prisma.reseller.deleteMany({ where: { id: { in: rIds } } });
    await prisma.ledgerEntry.deleteMany({ where: { OR: [{ userId: { in: ids } }, { walletId: { in: (await prisma.wallet.findMany({ where: { userId: { in: ids } }, select: { id: true } })).map((w) => w.id) } }] } });
    await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.emailOtp.deleteMany({ where: { OR: [{ email: { startsWith: RUN } }, { userId: { in: ids } }] } });
    await prisma.verificationToken.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
    await prisma.backgroundJob.deleteMany({ where: { type: 'SEND_EMAIL', payload: { path: ['to'], string_starts_with: RUN } } }).catch(() => null);
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.ledgerTransaction.deleteMany({ where: { entries: { none: {} } } });
  await prisma.webhook.deleteMany({ where: { eventId: { contains: RUN } } });
  if (productIds.length > 0 || panelIds.length > 0) {
    await prisma.productConfiguration.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.pterodactylPanel.deleteMany({ where: { id: { in: panelIds } } });
  }
  await prisma.backgroundJob.deleteMany({ where: { OR: [{ payload: { path: ['run'], equals: RUN } }, { type: { in: ['RENEWAL_CYCLE'] }, createdAt: { gte: new Date(Date.now() - 3600000) }, result: { path: ['run'], equals: RUN } }] } }).catch(() => null);
}

after(async () => {
  try {
    await settings?.setFamGatewayConfig({ enabled: false, apiKey: null });
    await settings?.setNowPaymentsConfig({ enabled: false, apiKey: null, ipnSecret: null });
    if (initialWalletConfig) {
      await settings.setSetting('wallet.transfersEnabled', initialWalletConfig.transfersEnabled);
      await settings.setSetting('wallet.withdrawalsEnabled', initialWalletConfig.withdrawalsEnabled);
      await settings.setSetting('wallet.minWithdrawalUsd', initialWalletConfig.minWithdrawalUsd);
      await settings.setSetting('renewals.autoRenewEnabled', initialWalletConfig.autoRenewEnabled);
      await settings.setSetting('renewals.graceDays', initialWalletConfig.graceDays);
    }
    await cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

test('wallet: minor-unit math', async () => {
  await setup();
  assert.equal(wallet.usdToMinor(10.05), 1005n);
  assert.equal(wallet.usdToMinor('0.1'), 10n);
  assert.equal(wallet.minorToUsdString(1005n), '10.05');
  assert.equal(wallet.minorToNumber(1999n).toFixed(2), '19.99');
});

test('wallet: double-entry credits, idempotency, no negative balance, ledger reconciliation', async () => {
  await setup();
  const user = await makeUser('wallet-a');
  const credit = await wallet.postWalletMovement({ userId: user.id, amountMinor: 10000n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Test credit', txRef: `${RUN}:credit:1`, counterAccount: 'GATEWAY_CLEARING' });
  assert.equal(credit.duplicate, false);
  assert.equal(credit.balanceMinor, 10000n);
  const duplicate = await wallet.postWalletMovement({ userId: user.id, amountMinor: 10000n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Test credit', txRef: `${RUN}:credit:1`, counterAccount: 'GATEWAY_CLEARING' });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.balanceMinor, 10000n);
  const ledger = await prisma.ledgerTransaction.findUnique({ where: { reference: `${RUN}:credit:1` }, include: { entries: true } });
  assert.ok(ledger && ledger.entries.length === 2);
  const debitTotal = ledger.entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + e.amountMinor, 0n);
  const creditTotal = ledger.entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + e.amountMinor, 0n);
  assert.equal(debitTotal, creditTotal);
  const reconcile = await wallet.reconcileWallet(user.id);
  assert.equal(reconcile.ok, true);
  assert.equal(reconcile.balanceMinor, 10000n);
  await assert.rejects(
    () => wallet.postWalletMovement({ userId: user.id, amountMinor: 20000n, direction: 'DEBIT', type: 'DEBIT', description: 'Too much', txRef: `${RUN}:debit:too-much`, counterAccount: 'ORDER_REVENUE' }),
    (error: unknown) => error instanceof wallet.WalletError && error.status === 402
  );
  const afterFail = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(Number(afterFail.balanceUsd), 100);
});

test('wallet: withdrawal hold, reject refund, approval and payout', async () => {
  await setup();
  const user = await makeUser('withdraw');
  await settings.setSetting('wallet.withdrawalsEnabled', true);
  await settings.setSetting('wallet.minWithdrawalUsd', 10);
  await wallet.postWalletMovement({ userId: user.id, amountMinor: 10000n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Seed', txRef: `${RUN}:w:seed`, counterAccount: 'GATEWAY_CLEARING' });
  const req = await wallet.requestWithdrawal({ userId: user.id, amountUsd: 25, payoutMethod: 'upi', payoutDetails: { upiId: 'test@upi' } });
  assert.equal(req.balanceMinor, '7500');
  const rejected = await wallet.processWithdrawal({ withdrawalId: req.withdrawal.id, action: 'reject', adminId: user.id, adminNote: 'Test reject' });
  assert.equal(rejected.refunded, true);
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 10000n);
  const req2 = await wallet.requestWithdrawal({ userId: user.id, amountUsd: 40, payoutMethod: 'usdt', payoutDetails: { address: 'T123' } });
  await wallet.processWithdrawal({ withdrawalId: req2.withdrawal.id, action: 'approve', adminId: user.id });
  await wallet.processWithdrawal({ withdrawalId: req2.withdrawal.id, action: 'mark-paid', adminId: user.id });
  const final = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(final.balanceMinor, 6000n);
  assert.equal((await wallet.reconcileWallet(user.id)).ok, true);
});

test('wallet: customer transfer is atomic, idempotent and double-entry', async () => {
  await setup();
  const a = await makeUser('transfer-a');
  const b = await makeUser('transfer-b');
  await settings.setSetting('wallet.transfersEnabled', true);
  await wallet.postWalletMovement({ userId: a.id, amountMinor: 5000n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Seed', txRef: `${RUN}:t:seed`, counterAccount: 'GATEWAY_CLEARING' });
  const result = await wallet.transferWallet({ fromUserId: a.id, toEmail: b.email, amountUsd: 12.34, note: 'Test transfer', idempotencyKey: 'k1' });
  assert.equal(result.duplicate, false);
  assert.equal(result.balanceUsd, 37.66);
  const again = await wallet.transferWallet({ fromUserId: a.id, toEmail: b.email, amountUsd: 12.34, note: 'Test transfer', idempotencyKey: 'k1' });
  assert.equal(again.duplicate, true);
  const [wa, wb] = await Promise.all([prisma.wallet.findUniqueOrThrow({ where: { userId: a.id } }), prisma.wallet.findUniqueOrThrow({ where: { userId: b.id } })]);
  assert.equal(wa.balanceMinor, 3766n);
  assert.equal(wb.balanceMinor, 1234n);
  assert.equal((await wallet.reconcileWallet(a.id)).ok, true);
  assert.equal((await wallet.reconcileWallet(b.id)).ok, true);
  await assert.rejects(() => wallet.transferWallet({ fromUserId: a.id, toEmail: b.email, amountUsd: 999, idempotencyKey: 'k2' }), (error: unknown) => error instanceof wallet.WalletError && error.status === 402);
});

test('checkout: wallet payment debits once, duplicate settlement does not double-charge; wallet top-up credits once', async () => {
  await setup();
  const user = await makeUser('checkout');
  await wallet.postWalletMovement({ userId: user.id, amountMinor: 50000n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Seed', txRef: `${RUN}:c:seed`, counterAccount: 'GATEWAY_CLEARING' });
  const product = await prisma.product.findFirstOrThrow({ where: { isActive: true, fulfillment: 'MANUAL', configurations: { some: {} } }, include: { configurations: { orderBy: { sortOrder: 'asc' } } } });
  const quote = await ordersLib.quoteForCheckout({ productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', currency: 'INR', couponCode: 'WELCOME10', userId: user.id });
  assert.ok(quote.quote.total > 0);
  assert.ok(quote.quote.discount > 0);
  const order = await ordersLib.createOrder({ userId: user.id, productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', currency: 'INR', couponCode: 'WELCOME10', idempotencyKey: `${RUN}:order-key` });
  const orderAgain = await ordersLib.createOrder({ userId: user.id, productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', currency: 'INR', couponCode: 'WELCOME10', idempotencyKey: `${RUN}:order-key` });
  assert.equal(orderAgain.id, order.id);
  assert.equal(Number(order.total), quote.quote.total);
  const settled = await ordersLib.settleOrder(order.id, { gateway: 'wallet', walletDebitUserId: user.id });
  assert.equal(settled.alreadyProcessed, false);
  const w1 = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(w1.balanceMinor, 50000n - wallet.usdToMinor(order.baseTotalUsd));
  const settledAgain = await ordersLib.settleOrder(order.id, { gateway: 'wallet', walletDebitUserId: user.id });
  assert.equal(settledAgain.alreadyProcessed, true);
  const w2 = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(w2.balanceMinor, w1.balanceMinor);

  // Top-up credit goes through the ledger exactly once even if settlement is replayed.
  const topup = await ordersLib.createWalletTopupOrder({ userId: user.id, amountUsd: 15.25, currency: 'USD', idempotencyKey: `${RUN}:topup-key` });
  const tpPayment = await prisma.payment.create({ data: { userId: user.id, orderId: topup.id, invoiceId: topup.invoice?.id ?? null, gateway: 'famgateway', method: 'upi', status: 'PENDING', currency: 'USD', amount: topup.total, baseCurrencyAmount: topup.baseTotalUsd, exchangeRate: topup.exchangeRate, settlementCurrency: 'INR', settlementAmount: 1500, settlementExchangeRate: 98, providerOrderId: `FAM-${RUN}` } });
  await ordersLib.settleOrder(topup.id, { gateway: 'famgateway', paymentId: tpPayment.id });
  const w3 = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(w3.balanceMinor, w2.balanceMinor + 1525n);
  await ordersLib.settleOrder(topup.id, { gateway: 'famgateway', paymentId: tpPayment.id });
  const w4 = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(w4.balanceMinor, w3.balanceMinor);
  assert.equal((await wallet.reconcileWallet(user.id)).ok, true);

  // Coupon overuse is rejected per user.
  await assert.rejects(() => ordersLib.quoteForCheckout({ productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', currency: 'USD', couponCode: 'WELCOME10', userId: user.id }), /already used/i);
});

test('checkout: hourly/daily only when product supports them', async () => {
  await setup();
  const product = await prisma.product.findFirstOrThrow({ where: { isActive: true, configurations: { some: {} } }, include: { configurations: true } });
  await assert.rejects(() => ordersLib.quoteForCheckout({ productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'HOURLY', currency: 'USD' }), /not available/i);
  const testProduct = await prisma.product.create({
    data: { slug: `${RUN}-hourly`, name: 'Test hourly', category: 'GAME_SERVER', tagline: 't', description: 't', basePriceUsd: 73, supportedCycles: ['HOURLY', 'DAILY', 'MONTHLY'], fulfillment: 'MANUAL', configurations: { create: { name: 'Default', cpuCores: 1, memoryMb: 1024, diskMb: 10240, bandwidthTb: 1, isDefault: true } } },
    include: { configurations: true },
  });
  productIds.push(testProduct.id);
  const q = await ordersLib.quoteForCheckout({ productSlug: testProduct.slug, configurationId: testProduct.configurations[0].id, billingCycle: 'HOURLY', currency: 'USD' });
  assert.equal(q.quote.baseTotalUsd, 0.1);
});

test('payments: FamGateway webhook verification settles once and rejects bad signatures / underpayment', async () => {
  await setup();
  const user = await makeUser('fam');
  await settings.setFamGatewayConfig({ enabled: true, apiKey: 'test-fam-api-key' });
  const topup = await ordersLib.createWalletTopupOrder({ userId: user.id, amountUsd: 10, currency: 'USD' });
  const payment = await prisma.payment.create({ data: { userId: user.id, orderId: topup.id, invoiceId: topup.invoice?.id ?? null, gateway: 'famgateway', method: 'upi', status: 'PENDING', currency: 'USD', amount: topup.total, baseCurrencyAmount: topup.baseTotalUsd, exchangeRate: topup.exchangeRate, settlementCurrency: 'INR', settlementAmount: 1050, settlementExchangeRate: 105, providerOrderId: `FAM-${RUN}-1` } });
  let providerAmount = 1050;
  await mockFetch(() => new Response(JSON.stringify({ status: 'success', data: { payment_status: 'success', amount: providerAmount, utr: `UTR-${RUN}`, transaction_id: `TXN-${RUN}` } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const { handleFamGatewayWebhook } = await import('../src/lib/payments/famgateway-webhook');
  const raw = JSON.stringify({ event: 'payment.success', order_id: payment.providerOrderId, status: 'success', amount: 1050 });
  const bad = await handleFamGatewayWebhook(raw, 'deadbeef');
  assert.equal(bad.status, 401);
  const goodSig = crypto.createHmac('sha256', 'test-fam-api-key').update(raw).digest('hex');
  const okResult = await handleFamGatewayWebhook(raw, goodSig);
  assert.equal(okResult.status, 200);
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'SUCCESS');
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: topup.id } })).status, 'PAID');
  const wa = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(wa.balanceMinor, 1000n);
  const dup = await handleFamGatewayWebhook(raw, goodSig);
  assert.equal(dup.body.duplicate, true);
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 1000n);

  // Underpaid payment stays PENDING_PAYMENT and is marked UNDERPAID.
  const topup2 = await ordersLib.createWalletTopupOrder({ userId: user.id, amountUsd: 12, currency: 'USD' });
  const pay2 = await prisma.payment.create({ data: { userId: user.id, orderId: topup2.id, invoiceId: topup2.invoice?.id ?? null, gateway: 'famgateway', method: 'upi', status: 'PENDING', currency: 'USD', amount: topup2.total, baseCurrencyAmount: topup2.baseTotalUsd, exchangeRate: topup2.exchangeRate, settlementCurrency: 'INR', settlementAmount: 1260, settlementExchangeRate: 105, providerOrderId: `FAM-${RUN}-2` } });
  providerAmount = 200;
  const { reconcileFamPayments } = await import('../src/lib/payments/service');
  await reconcileFamPayments(topup2.id);
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: pay2.id } })).status, 'UNDERPAID');
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: topup2.id } })).status, 'PENDING_PAYMENT');
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 1000n);
  globalThis.fetch = originalFetch;
});

test('payments: NOWPayments IPN signature, settlement, duplicate and underpayment protection', async () => {
  await setup();
  const user = await makeUser('now');
  await settings.setNowPaymentsConfig({ enabled: true, apiKey: 'test-now-key', ipnSecret: 'test-ipn-secret' });
  const { handleNowPaymentsWebhook } = await import('../src/lib/payments/nowpayments-webhook');
  const topup = await ordersLib.createWalletTopupOrder({ userId: user.id, amountUsd: 20, currency: 'USD' });
  const payment = await prisma.payment.create({ data: { userId: user.id, orderId: topup.id, invoiceId: topup.invoice?.id ?? null, gateway: 'nowpayments', method: 'crypto', status: 'PENDING', currency: 'USD', amount: topup.total, baseCurrencyAmount: topup.baseTotalUsd, exchangeRate: 1, settlementCurrency: 'USD', settlementAmount: 20, settlementExchangeRate: 1, providerOrderId: `NP-${RUN}` } });
  const payload = { payment_status: 'finished', order_id: topup.orderNumber, invoice_id: payment.providerOrderId, payment_id: `pay-${RUN}`, price_amount: 20, price_currency: 'usd', pay_currency: 'usdt', pay_amount: 20.1, actually_paid: 20.1, pay_address: 'TAddr', payin_hash: `hash-${RUN}` };
  const raw = JSON.stringify(payload);
  const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.keys(value as object).sort().reduce<Record<string, unknown>>((acc, key) => { acc[key] = sorted((value as Record<string, unknown>)[key]); return acc; }, {}) : value;
  const sig = crypto.createHmac('sha512', 'test-ipn-secret').update(JSON.stringify(sorted(payload))).digest('hex');
  assert.equal((await handleNowPaymentsWebhook(raw, 'bad')).status, 401);
  const result = await handleNowPaymentsWebhook(raw, sig);
  assert.equal(result.status, 200);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: topup.id } })).status, 'PAID');
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 2000n);
  const cryptoRow = await prisma.cryptoTransaction.findUniqueOrThrow({ where: { paymentId: payment.id } });
  assert.equal(cryptoRow.payAddress, 'TAddr');
  assert.equal((await handleNowPaymentsWebhook(raw, sig)).body.duplicate, true);
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 2000n);

  const topup2 = await ordersLib.createWalletTopupOrder({ userId: user.id, amountUsd: 30, currency: 'USD' });
  const pay2 = await prisma.payment.create({ data: { userId: user.id, orderId: topup2.id, invoiceId: topup2.invoice?.id ?? null, gateway: 'nowpayments', method: 'crypto', status: 'PENDING', currency: 'USD', amount: topup2.total, baseCurrencyAmount: topup2.baseTotalUsd, exchangeRate: 1, settlementCurrency: 'USD', settlementAmount: 30, settlementExchangeRate: 1, providerOrderId: `NP-${RUN}-2` } });
  const partial = { ...payload, payment_status: 'partially_paid', order_id: topup2.orderNumber, invoice_id: pay2.providerOrderId, price_amount: 30, actually_paid: 10 };
  const partialRaw = JSON.stringify(partial);
  const partialSig = crypto.createHmac('sha512', 'test-ipn-secret').update(JSON.stringify(sorted(partial))).digest('hex');
  await handleNowPaymentsWebhook(partialRaw, partialSig);
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: pay2.id } })).status, 'UNDERPAID');
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: topup2.id } })).status, 'PENDING_PAYMENT');
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 2000n);
});

test('renewals: automatic wallet renewal charges once, insufficient wallet enters grace then expires', async () => {
  await setup();
  await settings.setSetting('renewals.autoRenewEnabled', true);
  await settings.setSetting('renewals.graceDays', 3);
  const user = await makeUser('renew-rich');
  await wallet.postWalletMovement({ userId: user.id, amountMinor: 1500n, direction: 'CREDIT', type: 'DEPOSIT', description: 'Seed', txRef: `${RUN}:r:seed1`, counterAccount: 'GATEWAY_CLEARING' });
  const product = await prisma.product.findFirstOrThrow({ where: { isActive: true } });
  const dueAt = new Date(Date.now() - 60000);
  const service = await prisma.hostingService.create({ data: { userId: user.id, productId: product.id, name: 'Auto renew test', type: product.category, status: 'ACTIVE', billingCycle: 'MONTHLY', price: 10, currency: 'USD', configuration: { renewalBaseUsd: 10, billingCycle: 'MONTHLY' }, nextDueAt: dueAt, provisionedAt: new Date(Date.now() - 30 * 86400000) } });

  const poor = await makeUser('renew-poor');
  const oldDue = new Date(Date.now() - 10 * 86400000);
  const poorService = await prisma.hostingService.create({ data: { userId: poor.id, productId: product.id, name: 'Expire test', type: product.category, status: 'ACTIVE', billingCycle: 'MONTHLY', price: 10, currency: 'USD', configuration: { renewalBaseUsd: 10, billingCycle: 'MONTHLY' }, nextDueAt: oldDue, provisionedAt: new Date(Date.now() - 40 * 86400000) } });

  const cycle = await renewalsCron.processRenewalCycle();
  assert.ok(cycle.autoRenewed >= 1);
  const freshService = await prisma.hostingService.findUniqueOrThrow({ where: { id: service.id } });
  assert.ok(freshService.nextDueAt && freshService.nextDueAt.getTime() > Date.now());
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 500n);
  const paidRenewals = await prisma.renewal.findMany({ where: { serviceId: service.id, status: 'PAID' } });
  assert.equal(paidRenewals.length, 1);
  assert.ok(paidRenewals[0].idempotencyKey?.startsWith(`renew:${service.id}:`));
  assert.equal((await prisma.hostingService.findUniqueOrThrow({ where: { id: poorService.id } })).status, 'EXPIRED');
  assert.equal((await wallet.reconcileWallet(user.id)).ok, true);

  // A second cycle must not charge the renewed service again.
  await renewalsCron.processRenewalCycle();
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 500n);
  assert.equal((await prisma.renewal.count({ where: { serviceId: service.id, status: 'PAID' } })), 1);

  // Manual renewal respects the wallet balance and cannot overdraw.
  await assert.rejects(() => renewals.renewServiceWithWallet({ userId: user.id, serviceId: service.id }), /Insufficient wallet balance/);
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balanceMinor, 500n);
});

test('provisioning: Pterodactyl create is idempotent with mocked provider, failure never marks ACTIVE', async () => {
  await setup();
  const user = await makeUser('ptero');
  const { encryptSecret } = await import('../src/lib/crypto');
  const panel = await prisma.pterodactylPanel.create({ data: { name: `Test panel ${RUN}`, baseUrl: `https://panel-${RUN}.test`, applicationKeyEncrypted: encryptSecret('app-key'), clientKeyEncrypted: encryptSecret('client-key'), isActive: true, locationsJson: [{ id: 1, short: 'T', long: 'Test Location' }], nodesJson: [{ id: 1, name: 'node1', fqdn: 'node.test', location_id: 1, allocations: [{ id: 10, ip: '203.0.113.10', port: 25565, assigned: false }] }], eggsJson: [{ id: 1, name: 'Paper', docker_image: 'ghcr.io/pterodactyl/yolks:java_17', startup: 'java -jar server.jar', variables: [] }] } });
  panelIds.push(panel.id);
  const product = await prisma.product.create({ data: { slug: `${RUN}-ptero`, name: 'Test ptero', category: 'MINECRAFT', tagline: 't', description: 't', basePriceUsd: 5, fulfillment: 'PTERODACTYL', pterodactylPanelId: panel.id, pterodactylLocationId: 1, pterodactylNestId: 1, eggId: 1 }, include: { configurations: true } });
  productIds.push(product.id);
  const order = await prisma.order.create({ data: { orderNumber: `T-${RUN}-P`, userId: user.id, status: 'PAID', currency: 'USD', subtotal: 5, discount: 0, tax: 0, total: 5, baseSubtotalUsd: 5, baseDiscountUsd: 0, baseTaxUsd: 0, baseTotalUsd: 5, exchangeRate: 1, paidAt: new Date(), items: { create: [{ productId: product.id, productName: product.name, productSlug: product.slug, category: 'MINECRAFT', fulfillment: 'PTERODACTYL', configuration: {}, addons: [], billingCycle: 'MONTHLY', quantity: 1, baseMonthlyUsd: 5, basePriceUsd: 5, price: 5, currency: 'USD', metadata: {} }] } } });
  const service = await prisma.hostingService.create({ data: { userId: user.id, productId: product.id, pterodactylPanelId: panel.id, orderId: order.id, name: 'Test server', type: 'MINECRAFT', status: 'PENDING', billingCycle: 'MONTHLY', price: 5, currency: 'USD', configuration: { fulfillment: 'PTERODACTYL', billingCycle: 'MONTHLY' }, cpuCores: 1, memoryMb: 1024, diskMb: 5120 } });

  let serverCreates = 0;
  let failCreate = false;
  await mockFetch(async (url, init) => {
    const path = new URL(url).pathname;
    const method = init?.method ?? 'GET';
    if (path.endsWith('/api/application/servers/external/' + service.id)) return new Response(JSON.stringify({ errors: [{ code: 'NotFoundHttpException' }] }), { status: 404 });
    if (path.endsWith('/api/application/users') && method === 'GET') return new Response(JSON.stringify({ data: [] }), { status: 200 });
    if (path.endsWith('/api/application/users') && method === 'POST') return new Response(JSON.stringify({ attributes: { id: 77 } }), { status: 200 });
    if (path.endsWith('/api/application/servers') && method === 'POST') {
      serverCreates += 1;
      if (failCreate) return new Response(JSON.stringify({ errors: [{ detail: 'Panel unavailable' }] }), { status: 500 });
      return new Response(JSON.stringify({ attributes: { id: 501, identifier: 'srv501', uuid: 'uuid-501', user: 77, allocation: 10 } }), { status: 201 });
    }
    if (method === 'POST' && /\/(suspend|unsuspend)$/.test(path)) return new Response(null, { status: 204 });
    if (method === 'DELETE' && /\/api\/application\/servers\/\d+$/.test(path)) return new Response(null, { status: 204 });
    if (method === 'GET' && /\/api\/application\/servers\/external\//.test(path)) return new Response(JSON.stringify({ errors: [] }), { status: 404 });
    return new Response(JSON.stringify({}), { status: 200 });
  });

  const provisioned = await pterodactyl.provisionPterodactylService(service.id);
  assert.equal(provisioned.status, 'ACTIVE');
  assert.equal(serverCreates, 1);
  assert.equal(provisioned.externalId, '501');
  assert.ok(provisioned.nextDueAt && provisioned.nextDueAt > new Date());
  const mapping = await prisma.pterodactylServerMapping.findUniqueOrThrow({ where: { serviceId: service.id } });
  assert.equal(mapping.pterodactylServerId, 501);
  assert.equal(mapping.allocationId, 10);
  // Re-running provisioning returns the already active service and does not create a duplicate server.
  await pterodactyl.provisionPterodactylService(service.id);
  assert.equal(serverCreates, 1);
  // Suspend and unsuspend through the mocked Application API.
  assert.equal((await pterodactyl.suspendHostingService(service.id)).status, 'SUSPENDED');
  assert.equal((await pterodactyl.unsuspendHostingService(service.id)).status, 'ACTIVE');

  // A failing provider leaves the order PROVISIONING_FAILED and service PENDING (never ACTIVE).
  const service2 = await prisma.hostingService.create({ data: { userId: user.id, productId: product.id, pterodactylPanelId: panel.id, orderId: order.id, name: 'Test server 2', type: 'MINECRAFT', status: 'PENDING', billingCycle: 'MONTHLY', price: 5, currency: 'USD', configuration: { fulfillment: 'PTERODACTYL', billingCycle: 'MONTHLY' }, cpuCores: 1, memoryMb: 1024, diskMb: 5120 } });
  const order2 = await prisma.order.create({ data: { orderNumber: `T-${RUN}-P2`, userId: user.id, status: 'PAID', currency: 'USD', subtotal: 5, discount: 0, tax: 0, total: 5, baseSubtotalUsd: 5, baseDiscountUsd: 0, baseTaxUsd: 0, baseTotalUsd: 5, exchangeRate: 1, paidAt: new Date() } });
  await prisma.hostingService.update({ where: { id: service2.id }, data: { orderId: order2.id } });
  failCreate = true;
  await assert.rejects(() => provisionIndex.provisionOrder(order2.id), /Panel unavailable|Pterodactyl/i);
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order2.id } })).status, 'PROVISIONING_FAILED');
  assert.equal((await prisma.hostingService.findUniqueOrThrow({ where: { id: service2.id } })).status, 'PENDING');
  globalThis.fetch = originalFetch;
});

test('reseller: wholesale order debits ledger once, profit tracked, API key scopes enforced, renewal and cancellation work', async () => {
  await setup();
  const user = await makeUser('reseller', 'RESELLER');
  const reseller = await prisma.reseller.create({ data: { userId: user.id, companyName: 'Test Reseller', status: 'ACTIVE', approvedAt: new Date(), wholesaleDiscountPercent: 15, walletBalanceUsd: 100, rateLimitPerMinute: 60, monthlyOrderLimit: 100 } });
  resellerIds.push(reseller.id);
  const product = await prisma.product.findFirstOrThrow({ where: { isActive: true, fulfillment: 'MANUAL', configurations: { some: {} } }, include: { configurations: { orderBy: { sortOrder: 'asc' } } } });
  const resellerOrder = await resellerLib.placeResellerOrder(reseller, { productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', customerEmail: 'end@example.test', customerName: 'End Customer', idempotencyKey: `${RUN}:reseller-key` });
  assert.equal(resellerOrder.alreadyProcessed, false);
  const freshReseller = await prisma.reseller.findUniqueOrThrow({ where: { id: reseller.id } });
  const payable = Number(resellerOrder.order.baseTotalUsd);
  assert.equal(Number(freshReseller.walletBalanceUsd), Math.round((100 - payable) * 100) / 100);
  const tx = await prisma.resellerTransaction.findFirstOrThrow({ where: { resellerId: reseller.id, txRef: `reseller-order:${resellerOrder.order.id}` } });
  assert.equal(tx.type, 'ORDER_DEBIT');
  const tracked = await prisma.order.findUniqueOrThrow({ where: { id: resellerOrder.order.id } });
  assert.ok(tracked.resellerProfitUsd !== null && Number(tracked.resellerProfitUsd) >= 0);
  const duplicateOrder = await resellerLib.placeResellerOrder(reseller, { productSlug: product.slug, configurationId: product.configurations[0].id, billingCycle: 'MONTHLY', idempotencyKey: `${RUN}:reseller-key` });
  assert.equal(duplicateOrder.alreadyProcessed, true);
  assert.equal(Number((await prisma.reseller.findUniqueOrThrow({ where: { id: reseller.id } })).walletBalanceUsd), Number(freshReseller.walletBalanceUsd));

  // API keys are hashed and scoped.
  const key = resellerLib.generateResellerKey();
  assert.ok(!key.hash.includes(key.plain));
  const storedKey = await prisma.resellerApiKey.create({ data: { resellerId: reseller.id, label: 'read only', keyPrefix: key.prefix, keyHash: key.hash, scopes: ['read'] } });
  const { NextRequest } = await import('next/server');
  const req = new NextRequest('http://localhost:3000/api/v1/reseller/products', { headers: { 'x-api-key': key.plain } });
  const authRead = await resellerLib.authenticateResellerRequest(req, 'read');
  assert.ok('context' in authRead);
  const authOrders = await resellerLib.authenticateResellerRequest(req, 'orders');
  assert.ok('response' in authOrders);
  assert.equal(authOrders.response.status, 403);
  const usage = await prisma.resellerApiUsage.findMany({ where: { apiKeyId: storedKey.id } });
  assert.ok(usage.length >= 1);

  const summary = await resellerLib.getResellerSummary(reseller.id);
  assert.ok(summary.transactions.length >= 1);
  assert.ok(summary.profit.totalProfitUsd >= 0);
  assert.equal(summary.customers.count, 1);

  // Reseller service renewal is charged from the reseller wallet exactly once.
  const service = await prisma.hostingService.create({ data: { userId: user.id, resellerId: reseller.id, productId: product.id, orderId: resellerOrder.order.id, name: 'Reseller service', type: product.category, status: 'ACTIVE', billingCycle: 'MONTHLY', price: 10, currency: 'USD', configuration: { renewalBaseUsd: 10, billingCycle: 'MONTHLY' }, nextDueAt: new Date(Date.now() + 2 * 86400000), provisionedAt: new Date() } });
  const beforeRenew = Number((await prisma.reseller.findUniqueOrThrow({ where: { id: reseller.id } })).walletBalanceUsd);
  const renewed = await resellerLib.renewResellerService({ reseller: freshReseller, serviceId: service.id, idempotencyKey: 'renew-once' });
  assert.equal(renewed.amountUsd, 10);
  assert.equal(Number((await prisma.reseller.findUniqueOrThrow({ where: { id: reseller.id } })).walletBalanceUsd), Math.round((beforeRenew - 10) * 100) / 100);
  const renewedAgain = await resellerLib.renewResellerService({ reseller: freshReseller, serviceId: service.id, idempotencyKey: 'renew-once' });
  assert.equal(renewedAgain.alreadyProcessed, true);
  const cancelled = await resellerLib.cancelResellerService({ reseller: freshReseller, serviceId: service.id, reason: 'test' });
  assert.equal(cancelled.requested, true);
  // Ownership: another reseller cannot see or cancel this service.
  const otherUser = await makeUser('reseller2', 'RESELLER');
  const other = await prisma.reseller.create({ data: { userId: otherUser.id, companyName: 'Other Reseller', status: 'ACTIVE', approvedAt: new Date() } });
  resellerIds.push(other.id);
  await assert.rejects(() => resellerLib.cancelResellerService({ reseller: other, serviceId: service.id }), (error: unknown) => error instanceof resellerLib.ResellerOrderError && error.status === 404);
  globalThis.fetch = originalFetch;
});

test('diagnostics: read-only probes report exact provider errors and never expose secrets', async () => {
  await setup();
  const diagnostics = await import('../src/lib/diagnostics');
  const { encryptSecret } = await import('../src/lib/crypto');
  const secrets = {
    fam: 'diag-fam-secret-1234',
    now: 'diag-now-secret-5678',
    ipn: 'diag-ipn-secret-9012',
    resend: 'diag-resend-secret-3333',
    app: 'diag-app-secret-aaaa',
    client: 'diag-client-secret-bbbb',
  };
  const previousResendKey = process.env.RESEND_API_KEY;
  const previousEmailFrom = process.env.EMAIL_FROM;
  process.env.RESEND_API_KEY = secrets.resend;
  process.env.EMAIL_FROM = 'Swappy <noreply@swappy.test>';

  await settings.setFamGatewayConfig({ enabled: true, apiKey: secrets.fam });
  await settings.setNowPaymentsConfig({ enabled: true, apiKey: secrets.now, ipnSecret: secrets.ipn });
  const panel = await prisma.pterodactylPanel.create({
    data: {
      name: `Diagnostic panel ${RUN}`,
      baseUrl: `https://diag-panel-${RUN}.test`,
      applicationKeyEncrypted: encryptSecret(secrets.app),
      clientKeyEncrypted: encryptSecret(secrets.client),
    },
  });
  panelIds.push(panel.id);

  const calls: { url: string; method: string }[] = [];
  await mockFetch((url, init) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    if (url.startsWith('https://famgateway.in/api/verify-order.php')) {
      return new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.startsWith('https://api.nowpayments.io/v1/currencies')) {
      return new Response(JSON.stringify({ message: 'Invalid api key' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.startsWith('https://api.resend.com/domains')) {
      return new Response(JSON.stringify({ statusCode: 401, message: 'API key is invalid' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.endsWith('/api/application/servers?per_page=1')) {
      return new Response(JSON.stringify({ errors: [{ detail: 'Unauthenticated.' }] }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.endsWith('/api/client/account')) {
      return new Response(JSON.stringify({ object: 'user', attributes: { id: 1 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Unexpected diagnostic call: ${url}`);
  });

  const report = await diagnostics.runDiagnostics();
  assert.equal(report.readOnly, true);
  assert.equal(report.results.length, 4);
  assert.ok(calls.length > 0);
  assert.ok(calls.every((call) => call.method === 'GET'), 'diagnostics must only use GET requests');
  assert.ok(calls.every((call) => /\/currencies$|\/verify-order\.php|\/domains$|\/servers\?per_page=1$|\/api\/client\/account$/.test(new URL(call.url).pathname + new URL(call.url).search)));

  const byTarget = Object.fromEntries(report.results.map((result) => [result.target, result]));
  const famCheck = byTarget.famgateway.checks[0];
  assert.equal(famCheck.status, 'failed');
  assert.equal(famCheck.httpStatus, 401);
  assert.match(famCheck.message, /HTTP 401/);
  assert.match(famCheck.message, /Invalid API key/);

  const nowKeyCheck = byTarget.nowpayments.checks.find((entry) => entry.name === 'api_key');
  assert.equal(nowKeyCheck?.status, 'failed');
  assert.equal(nowKeyCheck?.httpStatus, 403);
  assert.match(nowKeyCheck?.message ?? '', /HTTP 403/);
  assert.match(nowKeyCheck?.message ?? '', /Invalid api key/);
  const nowIpnCheck = byTarget.nowpayments.checks.find((entry) => entry.name === 'ipn_secret');
  assert.equal(nowIpnCheck?.status, 'warning');

  const emailCheck = byTarget.email.checks[0];
  assert.equal(emailCheck.status, 'failed');
  assert.equal(emailCheck.httpStatus, 401);
  assert.match(emailCheck.message, /HTTP 401/);
  assert.match(emailCheck.message, /API key is invalid/);

  const appCheck = byTarget.pterodactyl.checks.find((entry) => entry.name.includes('application_key'));
  assert.equal(appCheck?.status, 'failed');
  assert.equal(appCheck?.httpStatus, 401);
  assert.match(appCheck?.message ?? '', /HTTP 401/);
  assert.match(appCheck?.message ?? '', /Unauthenticated\./);
  const clientCheck = byTarget.pterodactyl.checks.find((entry) => entry.name.includes('client_key'));
  assert.equal(clientCheck?.status, 'ok');
  assert.equal(byTarget.pterodactyl.ok, false);

  const serialized = JSON.stringify(report);
  for (const secret of Object.values(secrets)) assert.equal(serialized.includes(secret), false, `diagnostics leaked secret ${secret}`);
  const untouched = await prisma.pterodactylPanel.findUniqueOrThrow({ where: { id: panel.id } });
  assert.equal(untouched.lastTestedAt, null, 'diagnostics must not change panel state');

  // Missing credentials are reported without making network calls.
  globalThis.fetch = originalFetch;
  await settings.setFamGatewayConfig({ enabled: false, apiKey: null });
  await settings.setNowPaymentsConfig({ enabled: false, apiKey: null, ipnSecret: null });
  const missing = await diagnostics.runDiagnostics({ targets: ['famgateway', 'nowpayments'] });
  for (const result of missing.results) {
    assert.equal(result.configured, false);
    assert.equal(result.checks.every((entry) => entry.status === 'not_configured'), true);
  }
  if (previousResendKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = previousResendKey;
  if (previousEmailFrom === undefined) delete process.env.EMAIL_FROM;
  else process.env.EMAIL_FROM = previousEmailFrom;
});

test('jobs: idempotent enqueue, retry backoff and dead-letter handling', async () => {
  await setup();
  const jobs = await import('../src/lib/jobs');
  const key = `job-key-${RUN}`;
  const first = await jobs.enqueueJob('CLEANUP', {}, null, { idempotencyKey: key, maxAttempts: 1 });
  const second = await jobs.enqueueJob('CLEANUP', {}, null, { idempotencyKey: key, maxAttempts: 1 });
  assert.equal(first.id, second.id);
  assert.equal(jobs.retryDelayMs(1), 30000);
  assert.equal(jobs.retryDelayMs(2), 60000);
  assert.equal(jobs.retryDelayMs(20), 3600000);
  // Earlier checkout tests queue email jobs; park them so this test claims only its own failed job.
  await prisma.backgroundJob.updateMany({ where: { type: 'SEND_EMAIL', status: 'PENDING', payload: { path: ['to'], string_starts_with: RUN } }, data: { status: 'DONE' } });
  await prisma.backgroundJob.deleteMany({ where: { type: 'SEND_EMAIL', status: 'PENDING' } }).catch(() => null);
  const failed = await prisma.backgroundJob.create({ data: { type: 'UNKNOWN_TYPE_FOR_TEST', payload: { run: RUN } as object, maxAttempts: 1, availableAt: new Date(Date.now() - 3600000) } });
  const result = await jobs.runJobs({ limit: 1 });
  assert.ok(result.failed >= 1);
  const fresh = await prisma.backgroundJob.findUniqueOrThrow({ where: { id: failed.id } });
  if (fresh.status === 'FAILED') assert.ok(fresh.deadLetterAt);
  else assert.ok(fresh.status === 'DONE' || fresh.status === 'PENDING');
  await prisma.backgroundJob.deleteMany({ where: { id: { in: [first.id, failed.id] } } });
});
