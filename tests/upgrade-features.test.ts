import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const RUN = `upg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const userIds: string[] = [];
const productIds: string[] = [];
let prisma: typeof import('../src/lib/prisma').prisma;
let maintenance: typeof import('../src/lib/payments/maintenance');
let notifications: typeof import('../src/lib/notifications');
let priceSync: typeof import('../src/lib/price-sync');
let settings: typeof import('../src/lib/settings');
let saved: {
  fam: unknown;
  now: unknown;
  source: unknown;
  lastRunAt: unknown;
} | null = null;

async function setup() {
  if (prisma) return;
  prisma = (await import('../src/lib/prisma')).prisma;
  maintenance = await import('../src/lib/payments/maintenance');
  notifications = await import('../src/lib/notifications');
  priceSync = await import('../src/lib/price-sync');
  settings = await import('../src/lib/settings');
  saved = {
    fam: await settings.getSetting('payments.maintenance.famgateway', null),
    now: await settings.getSetting('payments.maintenance.nowpayments', null),
    source: await settings.getSetting('priceSync.source', null),
    lastRunAt: await settings.getSetting('priceSync.lastRunAt', null),
  };
}

async function makeUser(suffix: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
  const user = await prisma.user.create({
    data: { name: `Upgrade ${suffix}`, email: `${RUN}-${suffix}@example.test`, passwordHash: 'not-used-in-tests', emailVerifiedAt: new Date(), roleId: role.id, currency: 'USD' },
  });
  userIds.push(user.id);
  return user;
}

after(async () => {
  try {
    if (!prisma) return;
    if (saved) {
      await settings.setSetting('payments.maintenance.famgateway', saved.fam);
      await settings.setSetting('payments.maintenance.nowpayments', saved.now);
      await settings.setSetting('priceSync.source', saved.source);
      await settings.setSetting('priceSync.lastRunAt', saved.lastRunAt);
    }
    if (productIds.length > 0) {
      await prisma.priceSyncQueue.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.priceHistory.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
    await prisma.priceSyncRun.deleteMany({ where: { message: { contains: RUN } } }).catch(() => null);
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await prisma?.$disconnect();
  }
});

test('customer-facing copy helper removes forbidden supplier terms', async () => {
  const { customerSafeCopy, containsSupplierTerm } = await import('../src/lib/soulixer-ops');
  const text = customerSafeCopy('Soulixer runs Pterodactyl for reseller and rsl_ accounts.');
  assert.equal(containsSupplierTerm(text), false, text);
  assert.ok(text.includes('game panel'));
  assert.ok(text.includes('partner'));
});

test('payment maintenance: sanitize, disable, reason and audit actor are persisted per gateway', async () => {
  await setup();
  const empty = maintenance.sanitizeMaintenance(null);
  assert.deepEqual(empty, { disabled: false, reason: null, updatedAt: null, updatedBy: null });
  const actor = { id: 'admin-1', name: 'Admin', email: 'admin@example.test' };
  const before = await maintenance.getGatewayMaintenance('famgateway');
  const result = await maintenance.setGatewayMaintenance({ gateway: 'famgateway', disabled: true, reason: `${RUN} UPI maintenance`, actor });
  assert.equal(result.after.disabled, true);
  assert.equal(result.after.updatedBy?.email, actor.email);
  const fam = await maintenance.getGatewayMaintenance('famgateway');
  const now = await maintenance.getGatewayMaintenance('nowpayments');
  assert.equal(fam.disabled, true);
  assert.equal(fam.reason, `${RUN} UPI maintenance`);
  assert.equal(now.disabled, false, 'INR maintenance must not disable crypto');
  assert.equal(maintenance.CUSTOMER_MAINTENANCE_MESSAGE.famgateway.includes('maintenance'), true);
  assert.equal(maintenance.CUSTOMER_MAINTENANCE_MESSAGE.famgateway.includes('Existing invoices'), true);
  await assert.rejects(() => maintenance.setGatewayMaintenance({ gateway: 'nowpayments', disabled: true, reason: 'no', actor }), /reason between 3 and 300/);
  await maintenance.setGatewayMaintenance({ gateway: 'famgateway', disabled: false, reason: `${RUN} restored`, actor });
  assert.equal((await maintenance.getGatewayMaintenance('famgateway')).disabled, before.disabled);
});

test('notifications: dedupe per user, ownership filter, read state and pagination', async () => {
  await setup();
  const alice = await makeUser('alice');
  const bob = await makeUser('bob');
  const first = await notifications.notify(alice.id, { title: 'Payment received', body: 'Your payment was verified.', type: 'SUCCESS', kind: 'PAYMENT_RECEIVED', dedupeKey: `${RUN}:pay:1`, link: '/dashboard/invoices' });
  const duplicate = await notifications.notify(alice.id, { title: 'Payment received', body: 'Your payment was verified.', type: 'SUCCESS', kind: 'PAYMENT_RECEIVED', dedupeKey: `${RUN}:pay:1` });
  assert.equal(duplicate.id, first.id);
  assert.equal(await prisma.notification.count({ where: { userId: alice.id, dedupeKey: `${RUN}:pay:1` } }), 1);
  const bobNote = await notifications.notify(bob.id, { title: 'Order created', body: 'Your order was created.', kind: 'ORDER_CREATED', dedupeKey: `${RUN}:pay:1` });
  assert.notEqual(bobNote.id, first.id, 'same dedupe key is allowed for a different user');
  for (let i = 0; i < 24; i += 1) {
    await notifications.notify(alice.id, { title: `Update ${i}`, body: `Body ${i}`, kind: 'ORDER_STATUS_CHANGED', dedupeKey: `${RUN}:n:${i}` });
  }
  const pageOne = await prisma.notification.findMany({ where: { userId: alice.id }, orderBy: { createdAt: 'desc' }, skip: 0, take: 20 });
  const pageTwo = await prisma.notification.findMany({ where: { userId: alice.id }, orderBy: { createdAt: 'desc' }, skip: 20, take: 20 });
  assert.equal(pageOne.length, 20);
  assert.equal(pageTwo.length, 5);
  // Ownership is part of the update filter: Bob cannot mark Alice's notification as read.
  const cross = await prisma.notification.updateMany({ where: { id: first.id, userId: bob.id, readAt: null }, data: { readAt: new Date() } });
  assert.equal(cross.count, 0);
  const own = await prisma.notification.updateMany({ where: { id: first.id, userId: alice.id, readAt: null }, data: { readAt: new Date() } });
  assert.equal(own.count, 1);
  const all = await prisma.notification.updateMany({ where: { userId: alice.id, readAt: null }, data: { readAt: new Date() } });
  assert.equal(all.count, 24);
  assert.equal(await prisma.notification.count({ where: { userId: alice.id, readAt: null } }), 0);
  assert.equal(await prisma.notification.count({ where: { userId: bob.id, readAt: null } }), 1, 'mark-all-read only touches the caller');
});

test('price sync: guardrails reject invalid prices and queue changes over ±20%', () => {
  assert.equal(priceSync.isUsablePrice(0), false);
  assert.equal(priceSync.isUsablePrice(-4), false);
  assert.equal(priceSync.isUsablePrice(Number.NaN), false);
  assert.equal(priceSync.isUsablePrice(9.5), true);
  assert.deepEqual(priceSync.evaluatePriceChange(10, 12), { action: 'apply', changePercent: 20 });
  assert.deepEqual(priceSync.evaluatePriceChange(10, 8), { action: 'apply', changePercent: -20 });
  assert.deepEqual(priceSync.evaluatePriceChange(10, 12.01), { action: 'queue', changePercent: 20.1 });
  assert.deepEqual(priceSync.evaluatePriceChange(10, 7), { action: 'queue', changePercent: -30 });
  assert.equal(priceSync.evaluatePriceChange(10, 0).action, 'reject');
  assert.equal(priceSync.evaluatePriceChange(10, -1).action, 'reject');
  assert.equal(priceSync.evaluatePriceChange(10, '').action, 'reject');
  assert.equal(priceSync.sanitizePriceSyncSource({ url: 'http://insecure.example', apiKey: 'x' }), null);
  assert.equal(priceSync.sanitizePriceSyncSource({ url: 'https://feed.example/prices', apiKey: ' x ' })?.url, 'https://feed.example/prices');
  const feed = priceSync.parsePriceFeed({ products: [{ slug: 'a', priceUsd: 5 }, { slug: 'b', priceUsd: 0 }, { slug: 'c', priceUsd: '7.25' }, { slug: '', priceUsd: 3 }] });
  assert.deepEqual(feed.entries, [{ slug: 'a', priceUsd: 5 }, { slug: 'c', priceUsd: 7.25 }]);
  assert.equal(feed.skipped, 2);
});

test('price sync: no configured source changes no prices and records a skipped run', async () => {
  await setup();
  await priceSync.setPriceSyncSource(null);
  const product = await prisma.product.create({
    data: { slug: `${RUN}-nosource`, name: 'No source product', category: 'LINUX_VPS', tagline: 't', description: 't', basePriceUsd: 12, supplierCostUsd: 6, fulfillment: 'MANUAL' },
  });
  productIds.push(product.id);
  const result = await priceSync.runPriceSync({ fetchImpl: async () => { throw new Error('fetch must not be called without a source'); } });
  assert.equal(result.status, 'SKIPPED');
  assert.equal(result.result, 'NO_SOURCE');
  assert.equal(result.changed, 0);
  const after = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
  assert.equal(Number(after.supplierCostUsd), 6);
  assert.equal(Number(after.basePriceUsd), 12, 'customer price must stay separate and unchanged');
  const lastRun = await prisma.priceSyncRun.findFirst({ where: { result: 'NO_SOURCE' }, orderBy: { startedAt: 'desc' } });
  assert.ok(lastRun);
  assert.equal(lastRun.errors, 0);
});

test('price sync: applies in-band changes to supplier cost only, queues large changes and keeps history', async () => {
  await setup();
  const product = await prisma.product.create({
    data: { slug: `${RUN}-feed`, name: 'Feed product', category: 'LINUX_VPS', tagline: 't', description: 't', basePriceUsd: 20, supplierCostUsd: 10, fulfillment: 'MANUAL' },
  });
  productIds.push(product.id);
  await priceSync.setPriceSyncSource({ url: 'https://feed.example/prices.json', apiKey: 'secret-key' });
  let authHeader = '';
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    assert.equal(url, 'https://feed.example/prices.json');
    authHeader = (init?.headers as Record<string, string>)?.Authorization ?? '';
    return new Response(JSON.stringify([{ slug: product.slug, priceUsd: 11 }, { slug: `${RUN}-missing`, priceUsd: 4 }, { slug: product.slug, priceUsd: 0 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  const result = await priceSync.runPriceSync({ fetchImpl });
  assert.equal(result.status, 'COMPLETED');
  assert.equal(authHeader, 'Bearer secret-key');
  assert.equal(result.changed, 1);
  assert.equal(result.queued, 0);
  assert.ok(result.errors >= 1);
  const updated = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
  assert.equal(Number(updated.supplierCostUsd), 11);
  assert.equal(Number(updated.basePriceUsd), 20, 'customer price must not change during supplier sync');
  const history = await prisma.priceHistory.findMany({ where: { productId: product.id } });
  assert.equal(history.length, 1);
  assert.equal(Number(history[0].oldPriceUsd), 10);
  assert.equal(Number(history[0].newPriceUsd), 11);

  const bigChange = (async () => new Response(JSON.stringify([{ slug: product.slug, priceUsd: 30 }]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  const queuedResult = await priceSync.runPriceSync({ fetchImpl: bigChange });
  assert.equal(queuedResult.queued, 1);
  assert.equal(queuedResult.changed, 0);
  const pending = await prisma.priceSyncQueue.findFirstOrThrow({ where: { productId: product.id, status: 'PENDING' } });
  assert.equal(Number(pending.oldPriceUsd), 11);
  assert.equal(Number(pending.proposedPriceUsd), 30);
  assert.ok(Math.abs(Number(pending.changePercent)) > 20);
  assert.equal(Number((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).supplierCostUsd), 11, 'queued price is not applied before approval');
  // A repeated run with the same proposed price must not create a duplicate queue row.
  const repeat = await priceSync.runPriceSync({ fetchImpl: bigChange });
  assert.equal(repeat.queued, 0);
  assert.equal(await prisma.priceSyncQueue.count({ where: { productId: product.id, status: 'PENDING' } }), 1);

  const approved = await priceSync.approveQueuedPrice(pending.id, 'admin-test');
  assert.equal(approved.priceUsd, 30);
  const afterApprove = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
  assert.equal(Number(afterApprove.supplierCostUsd), 30);
  assert.equal(Number(afterApprove.basePriceUsd), 20);
  assert.equal(await prisma.priceHistory.count({ where: { productId: product.id } }), 2);
  assert.equal((await prisma.priceSyncQueue.findUniqueOrThrow({ where: { id: pending.id } })).status, 'APPROVED');
  await priceSync.setPriceSyncSource(null);
});

test('price sync cron endpoint requires CRON_SECRET and rejects missing or wrong secrets', async () => {
  await setup();
  const { NextRequest } = await import('next/server');
  const { GET } = await import('../src/app/api/cron/price-sync/route');
  const previous = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    const unconfigured = await GET(new NextRequest('http://localhost/api/cron/price-sync'));
    assert.equal(unconfigured.status, 503);
    process.env.CRON_SECRET = 'test-cron-secret';
    const wrong = await GET(new NextRequest('http://localhost/api/cron/price-sync', { headers: { authorization: 'Bearer wrong' } }));
    assert.equal(wrong.status, 401);
    const missing = await GET(new NextRequest('http://localhost/api/cron/price-sync'));
    assert.equal(missing.status, 401);
    await priceSync.setPriceSyncSource(null);
    const allowed = await GET(new NextRequest('http://localhost/api/cron/price-sync', { headers: { authorization: 'Bearer test-cron-secret' } }));
    assert.equal(allowed.status, 200);
    const body = await allowed.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.result, 'NO_SOURCE');
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
