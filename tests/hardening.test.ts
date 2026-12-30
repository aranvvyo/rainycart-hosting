import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

// Integration tests only ever target the dedicated test database when TEST_DATABASE_URL is set.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const RUN = `harden-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const userIds: string[] = [];
const productIds: string[] = [];
let prisma: typeof import('../src/lib/prisma').prisma;

async function setup() {
  if (prisma) return;
  prisma = (await import('../src/lib/prisma')).prisma;
}

async function makeUser(suffix: string, status: 'ACTIVE' | 'BANNED' = 'ACTIVE') {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
  const user = await prisma.user.create({
    data: {
      name: `Hardening ${suffix}`,
      email: `${RUN}-${suffix}@example.test`,
      passwordHash: 'not-used-in-tests',
      emailVerifiedAt: new Date(),
      roleId: role.id,
      currency: 'USD',
      status,
    },
  });
  userIds.push(user.id);
  return user;
}

after(async () => {
  try {
    if (!prisma) return;
    if (userIds.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.order.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.invoice.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.wallet.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (productIds.length > 0) {
      await prisma.productConfiguration.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
  } finally {
    await prisma?.$disconnect();
  }
});

test('login: repeated wrong passwords are rate-limited per account and per IP', async () => {
  await setup();
  const { clearMemoryCache } = await import('../src/lib/redis');
  clearMemoryCache();
  const { NextRequest } = await import('next/server');
  const { POST } = await import('../src/app/api/auth/[...action]/route');
  const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const email = `${RUN}-login@example.test`;
  let limited = 0;
  for (let i = 0; i < 12; i += 1) {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, origin: 'http://localhost:3000', host: 'localhost:3000' },
      body: JSON.stringify({ email, password: 'WrongPassword123' }),
    });
    const response = await POST(req, { params: Promise.resolve({ action: ['login'] }) });
    if (response.status === 429) limited += 1;
  }
  assert.ok(limited >= 1, 'wrong-password attempts must hit a 429 rate limit');
});

test('RBAC: a CUSTOMER receives 403 from every admin API resource guard', async () => {
  const { PERMISSION_FOR, guard } = await import('../src/lib/admin-rbac');
  const { canAccessAdmin } = await import('../src/lib/auth');
  const customer = {
    id: 'customer-1',
    role: { key: 'CUSTOMER', isStaff: false, permissions: [] },
  } as unknown as Parameters<typeof guard>[0];
  assert.equal(canAccessAdmin(customer), false);
  const segments = Object.keys(PERMISSION_FOR);
  assert.ok(segments.length > 20);
  for (const segment of segments) {
    const response = guard(customer, segment);
    assert.ok(response, `segment ${segment} must deny a customer`);
    assert.equal(response.status, 403, `segment ${segment} must return 403`);
  }
});

test('idempotency: a repeated Idempotency-Key returns the original order and invoice', async () => {
  await setup();
  const { NextRequest } = await import('next/server');
  const { idempotencyKeyFrom } = await import('../src/lib/http');
  const { createOrder } = await import('../src/lib/orders');
  const headerReq = new NextRequest('http://localhost/api/orders', { headers: { 'idempotency-key': `${RUN}-key-12345` } });
  assert.equal(idempotencyKeyFrom(headerReq), `${RUN}-key-12345`);
  assert.equal(idempotencyKeyFrom(new NextRequest('http://localhost/api/orders', { headers: { 'idempotency-key': 'short' } })), null);

  const user = await makeUser('idem');
  const product = await prisma.product.create({
    data: {
      slug: `${RUN}-idem`,
      name: 'Idempotency product',
      category: 'LINUX_VPS',
      tagline: 't',
      description: 't',
      basePriceUsd: 10,
      fulfillment: 'MANUAL',
      configurations: { create: { name: 'Default', cpuCores: 1, memoryMb: 1024, diskMb: 10240, bandwidthTb: 1, isDefault: true } },
    },
    include: { configurations: true },
  });
  productIds.push(product.id);
  const key = `${RUN}-order-idempotency`;
  const params = {
    userId: user.id,
    productSlug: product.slug,
    configurationId: product.configurations[0].id,
    billingCycle: 'MONTHLY' as const,
    currency: 'USD' as const,
    idempotencyKey: key,
  };
  const first = await createOrder(params);
  const second = await createOrder(params);
  assert.equal(second.id, first.id);
  assert.equal(second.orderNumber, first.orderNumber);
  assert.equal(second.invoice?.id, first.invoice?.id);
  assert.equal(await prisma.order.count({ where: { userId: user.id, idempotencyKey: key } }), 1);
});

test('sessions: a banned user session is rejected and an active session resolves', async () => {
  await setup();
  const { resolveSessionUser } = await import('../src/lib/auth');
  const { sha256 } = await import('../src/lib/crypto');
  const active = await makeUser('session-active');
  const banned = await makeUser('session-banned', 'BANNED');
  const activeToken = `tok-${RUN}-active`;
  const bannedToken = `tok-${RUN}-banned`;
  await prisma.session.create({ data: { userId: active.id, tokenHash: sha256(activeToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() + 3600000) } });
  await prisma.session.create({ data: { userId: banned.id, tokenHash: sha256(bannedToken), csrfToken: 'csrf', expiresAt: new Date(Date.now() + 3600000) } });
  assert.equal((await resolveSessionUser(activeToken))?.id, active.id);
  assert.equal(await resolveSessionUser(bannedToken), null);
});

test("orders: one customer cannot read another customer's order", async () => {
  await setup();
  const { getOwnedOrder } = await import('../src/lib/orders');
  const owner = await makeUser('order-owner');
  const other = await makeUser('order-other');
  const order = await prisma.order.create({
    data: {
      orderNumber: `T-${RUN}-ISO`,
      userId: owner.id,
      status: 'PENDING_PAYMENT',
      currency: 'USD',
      subtotal: 5,
      discount: 0,
      tax: 0,
      total: 5,
      baseSubtotalUsd: 5,
      baseDiscountUsd: 0,
      baseTaxUsd: 0,
      baseTotalUsd: 5,
      exchangeRate: 1,
    },
  });
  assert.equal((await getOwnedOrder(order.id, owner.id))?.id, order.id);
  assert.equal(await getOwnedOrder(order.id, other.id), null);
});

test('uploads: SVG and spoofed files are rejected, and stored names are random UUIDs', async () => {
  const { parseTicketAttachment } = await import('../src/lib/ticket-files');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  assert.throws(() => parseTicketAttachment({ name: 'x.svg', mime: 'image/svg+xml', dataBase64: svg }), /SVG/i);
  assert.throws(() => parseTicketAttachment({ name: 'x.png', mime: 'image/png', dataBase64: Buffer.from('not a png').toString('base64') }), /do not match/i);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
  const parsed = parseTicketAttachment({ name: 'original-name.png', mime: 'image/png', dataBase64: png });
  assert.ok(parsed);
  assert.match(parsed.name, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/);
  assert.equal(parsed.name.includes('original-name'), false);
});

test('cache: public cache calls the loader directly when Upstash is not configured', async () => {
  const previousUrl = process.env.UPSTASH_REDIS_REST_URL;
  const previousToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const previousKvUrl = process.env.KV_REST_API_URL;
  const previousKvToken = process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  try {
    const { publicCache } = await import('../src/lib/cache');
    let calls = 0;
    const first = await publicCache('test:key', 300, async () => {
      calls += 1;
      return { value: 42 };
    });
    const second = await publicCache('test:key', 300, async () => {
      calls += 1;
      return { value: 42 };
    });
    assert.deepEqual(first, { value: 42 });
    assert.deepEqual(second, { value: 42 });
    assert.equal(calls, 2, 'without Redis the database loader runs directly');
  } finally {
    if (previousUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = previousUrl;
    if (previousToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = previousToken;
    if (previousKvUrl !== undefined) process.env.KV_REST_API_URL = previousKvUrl;
    if (previousKvToken !== undefined) process.env.KV_REST_API_TOKEN = previousKvToken;
  }
});

test('headers: HSTS, nosniff, referrer policy and CSP are configured', async () => {
  const configModule = await import('../next.config');
  const config = configModule.default;
  const rules = await config.headers!();
  const headers = Object.fromEntries(rules[0].headers.map((header) => [header.key, header.value]));
  assert.equal(headers['Strict-Transport-Security'], 'max-age=63072000; includeSubDomains; preload');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.match(headers['Content-Security-Policy'], /default-src 'self'/);
  assert.match(headers['Content-Security-Policy'], /https:\/\/famgateway\.in/);
  assert.equal(config.compress, true);
});
