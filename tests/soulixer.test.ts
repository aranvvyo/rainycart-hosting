import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SERVICE_OPERATIONS,
  checkServiceOperation,
  findServiceOperation,
  isSoulixerAdmin,
  canRevealPasswords,
  requiresAdminForPayload,
  stripProxyFields,
  type AccessContext,
  type SoulixerOperation,
} from '../src/lib/soulixer-ops';
import { mapSoulixerStatus, parseRetryAfterMs, retryDelayMs, shouldRetry, sanitiseSoulixerMessage, soulixerDetails, SoulixerError, soulixerRequest } from '../src/lib/soulixer';

try {
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* env injected by CI */
}

const customer = (assigned = true, status = 'ACTIVE'): AccessContext => ({
  userId: 'user-1',
  roleKey: 'CUSTOMER',
  isStaff: false,
  canManageCustomers: false,
  assignment: assigned ? { userId: 'user-1', status } : null,
});

const owner: AccessContext = { userId: 'owner-1', roleKey: 'SUPER_ADMIN', isStaff: true, canManageCustomers: true, assignment: null };
const admin = (assigned: boolean, canManage = true): AccessContext => ({
  userId: 'admin-1',
  roleKey: 'ADMIN',
  isStaff: true,
  canManageCustomers: canManage,
  assignment: assigned ? { userId: 'admin-1', status: 'ACTIVE' } : null,
});

function operationFor(method: string, path: string): SoulixerOperation {
  const found = findServiceOperation(method, path.split('/').filter(Boolean));
  assert.ok(found, `operation ${method} /${path} must exist in the spec catalogue`);
  return found;
}

/* --------------------------- Permission matrix --------------------------- */

test('operation catalogue has unique method and path pairs and valid flags', () => {
  const seen = new Set<string>();
  for (const operation of SERVICE_OPERATIONS) {
    const key = `${operation.method} ${operation.subpath.join('/')}`;
    assert.equal(seen.has(key), false, `duplicate operation ${key}`);
    seen.add(key);
    assert.ok(operation.permission.length > 0, `${operation.key} has a spec permission`);
    if (operation.destructive) assert.equal(operation.confirm, true, `${operation.key} needs typed confirmation`);
  }
  // No invented endpoints: the service-scoped catalogue is the 56 service operations from the spec.
  assert.equal(SERVICE_OPERATIONS.length, 56);
  assert.equal(findServiceOperation('POST', ['power', 'change-owner']), null);
  assert.equal(findServiceOperation('DELETE', []), null);
});

test('assignments: customers control only their own active service', () => {
  const power = operationFor('POST', 'power');
  const logs = operationFor('GET', 'console/logs');
  const files = operationFor('GET', 'files');

  assert.equal(checkServiceOperation(customer(true), power).allowed, true);
  assert.equal(checkServiceOperation(customer(true), logs).allowed, true);
  assert.equal(checkServiceOperation(customer(true), files).allowed, true);

  const unassigned = checkServiceOperation(customer(false), power);
  assert.equal(unassigned.allowed, false);
  if (!unassigned.allowed) assert.equal(unassigned.status, 404);

  const otherUser: AccessContext = { ...customer(false), assignment: { userId: 'someone-else', status: 'ACTIVE' } };
  const denied = checkServiceOperation(otherUser, power);
  assert.equal(denied.allowed, false);
  if (!denied.allowed) assert.equal(denied.status, 404);

  const paused = checkServiceOperation(customer(true, 'PAUSED'), power);
  assert.equal(paused.allowed, false);
  if (!paused.allowed) assert.equal(paused.status, 403);

  const revoked = checkServiceOperation(customer(true, 'REVOKED'), power);
  assert.equal(revoked.allowed, false);
  if (!revoked.allowed) assert.equal(revoked.status, 404);
});

test('destructive service actions are admin-only by default', () => {
  const adminOnlyKeys = SERVICE_OPERATIONS.filter((operation) => operation.adminOnly).map((operation) => operation.key).sort();
  assert.deepEqual(adminOnlyKeys, ['backups-restore', 'databases-delete', 'databases-rotate', 'power-kill', 'settings-reinstall']);

  for (const key of adminOnlyKeys) {
    const operation = SERVICE_OPERATIONS.find((item) => item.key === key)!;
    const customerDecision = checkServiceOperation(customer(true), operation);
    assert.equal(customerDecision.allowed, false, `customer must not run ${key}`);
    if (!customerDecision.allowed) assert.equal(customerDecision.status, 403);
    const ownerDecision = checkServiceOperation(owner, operation);
    assert.equal(ownerDecision.allowed, true, `owner must be able to run ${key}`);
  }
});

test('owner (SUPER_ADMIN) can open any service regardless of assignment', () => {
  const details = operationFor('GET', '');
  const decision = checkServiceOperation(owner, details);
  assert.equal(decision.allowed, true);
  if (decision.allowed) assert.equal(decision.ownerOverride, true);

  const assignedOwner = checkServiceOperation({ ...owner, assignment: { userId: 'owner-1', status: 'ACTIVE' } }, details);
  assert.equal(assignedOwner.allowed, true);
  if (assignedOwner.allowed) assert.equal(assignedOwner.ownerOverride, false);
});

test('staff without assignment and without permission do not get owner override', () => {
  const details = operationFor('GET', '');
  const staffNoAssignment = checkServiceOperation(admin(false), details);
  assert.equal(staffNoAssignment.allowed, false);
  if (!staffNoAssignment.allowed) assert.equal(staffNoAssignment.status, 404);

  const supportAssigned = checkServiceOperation({ ...admin(true, false), roleKey: 'SUPPORT' }, operationFor('POST', 'power/kill'));
  assert.equal(supportAssigned.allowed, false);
  if (!supportAssigned.allowed) assert.equal(supportAssigned.status, 403);

  const adminAssigned = checkServiceOperation(admin(true, true), operationFor('POST', 'power/kill'));
  assert.equal(adminAssigned.allowed, true);

  const supportAdmin = checkServiceOperation({ ...admin(true, true), roleKey: 'SUPPORT' }, operationFor('POST', 'backups/restore'));
  assert.equal(supportAdmin.allowed, true);
});

test('admin helpers, password reveal and software reinstall rule', () => {
  assert.equal(isSoulixerAdmin({ roleKey: 'SUPER_ADMIN', isStaff: true, canManageCustomers: false }), true);
  assert.equal(isSoulixerAdmin({ roleKey: 'ADMIN', isStaff: true, canManageCustomers: true }), true);
  assert.equal(isSoulixerAdmin({ roleKey: 'CUSTOMER', isStaff: false, canManageCustomers: true }), false);
  assert.equal(canRevealPasswords({ roleKey: 'SUPPORT', isStaff: true, canManageCustomers: false }), false);
  assert.equal(canRevealPasswords({ roleKey: 'SUPPORT', isStaff: true, canManageCustomers: true }), true);

  const software = operationFor('POST', 'software/change');
  assert.equal(software.adminOnly, false);
  assert.equal(requiresAdminForPayload(software, { reinstall: false }), false);
  assert.equal(requiresAdminForPayload(software, { reinstall: true }), true);
  assert.equal(requiresAdminForPayload(operationFor('POST', 'power'), { reinstall: true }), false);
});

test('proxy-only confirmation field is removed before upstream calls', () => {
  const stripped = stripProxyFields({ uuid: 'abc', confirmation: 'CONFIRM', confirmed: true });
  assert.deepEqual(stripped, { uuid: 'abc', confirmed: true });
  assert.equal('confirmation' in stripped, false);
});

/* ------------------------------ Error mapping ----------------------------- */

test('Soulixer status codes map to clear user-facing messages', () => {
  const expected = [401, 403, 404, 409, 422, 429, 502];
  for (const status of expected) {
    const mapped = mapSoulixerStatus(status);
    assert.ok(mapped.message.length > 20, `status ${status} has a clear message`);
    assert.equal(mapped.upstreamStatus, status);
  }
  assert.equal(mapSoulixerStatus(401).responseStatus, 502, 'bad server token is a gateway error');
  assert.match(mapSoulixerStatus(401).message, /credentials/i);
  assert.match(mapSoulixerStatus(403).message, /denied|permission/i);
  assert.match(mapSoulixerStatus(404).message, /not find/i);
  assert.match(mapSoulixerStatus(409).message, /conflicts/i);
  assert.match(mapSoulixerStatus(422).message, /input values/i);
  assert.match(mapSoulixerStatus(429).message, /rate limit/i);
  assert.match(mapSoulixerStatus(502).message, /could not complete/i);
  assert.equal(mapSoulixerStatus(404).responseStatus, 404);
  assert.equal(mapSoulixerStatus(503).responseStatus, 502);
  const withDetails = mapSoulixerStatus(422, { message: 'Invalid', errors: { database: ['The database field is required.'] } });
  assert.match(withDetails.message, /database: The database field is required\./);
  assert.equal(withDetails.details.length, 1);
});

test('error sanitising never leaks reseller tokens', () => {
  const token = 'rsl_abcdefghijklmnopqrstuvwxyz123456';
  assert.equal(sanitiseSoulixerMessage(`Bad token ${token} here`).includes(token), false);
  assert.ok(sanitiseSoulixerMessage(`Bad token ${token}`).includes('[redacted]'));
  assert.equal(sanitiseSoulixerMessage('Bearer rsl_secret').includes('rsl_secret'), false);
  const details = soulixerDetails({ message: `Token ${token} rejected`, errors: { key: [`Value ${token} bad`] } });
  assert.equal(details.join(' ').includes(token), false);
  assert.deepEqual(soulixerDetails({ message: 'Plain error' }), ['Plain error']);
  assert.deepEqual(soulixerDetails(null), []);
});

test('retry rules: only GET retries and Retry-After is honoured', () => {
  assert.equal(shouldRetry('GET', 429), true);
  assert.equal(shouldRetry('GET', 502), true);
  assert.equal(shouldRetry('GET', 400), false);
  assert.equal(shouldRetry('POST', 429), false);
  assert.equal(shouldRetry('PUT', 502), false);
  assert.equal(shouldRetry('PATCH', 503), false);
  assert.equal(shouldRetry('DELETE', 429), false);
  assert.equal(shouldRetry('GET'), true);

  assert.equal(parseRetryAfterMs('3'), 3000);
  assert.equal(parseRetryAfterMs('999'), 30_000, 'long waits are capped');
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs('nonsense'), null);
  const now = Date.UTC(2027, 0, 1, 0, 0, 0);
  assert.equal(parseRetryAfterMs('Fri, 01 Jan 2027 00:00:05 GMT', now), 5000);
  assert.equal(retryDelayMs(0, 4200), 4200);
  assert.ok(retryDelayMs(0) >= 300 && retryDelayMs(0) < 400);
  assert.ok(retryDelayMs(5) >= 3000 && retryDelayMs(5) < 3100);
});

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

test('GET retries on 429 and 502 with backoff and returns the successful payload', async () => {
  const previous = process.env.SOULIXER_API_TOKEN;
  process.env.SOULIXER_API_TOKEN = 'rsl_test_token_for_unit_test';
  try {
    const calls: Array<{ url: string; method: string; auth: string | null }> = [];
    const sleeps: number[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(input), method: init?.method ?? 'GET', auth: headers.get('authorization') });
      if (calls.length === 1) return jsonResponse(429, { message: 'Slow down' }, { 'Retry-After': '2' });
      if (calls.length === 2) return jsonResponse(502, { message: 'Upstream failed' });
      return jsonResponse(200, { data: [{ id: 12, slug: 'panel', name: 'Panel' }], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 } });
    }) as typeof fetch;

    const result = await soulixerRequest<Array<{ id: number }>>('GET', '/panels', { query: { page: 2, per_page: 10 }, fetchImpl, sleep: async (ms) => { sleeps.push(ms); } });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].auth, 'Bearer rsl_test_token_for_unit_test');
    assert.ok(calls[0].url.includes('/panels?') && calls[0].url.includes('page=2') && calls[0].url.includes('per_page=10'));
    assert.equal(sleeps[0], 2000, 'Retry-After is respected on 429');
    assert.ok(sleeps[1] >= 300, 'GET 502 uses exponential backoff');
    assert.equal(result.data?.[0].id, 12);
    assert.equal(result.meta?.total, 1);
  } finally {
    if (previous === undefined) delete process.env.SOULIXER_API_TOKEN;
    else process.env.SOULIXER_API_TOKEN = previous;
  }
});

test('POST/PUT/PATCH/DELETE are never retried automatically', async () => {
  const previous = process.env.SOULIXER_API_TOKEN;
  process.env.SOULIXER_API_TOKEN = 'rsl_test_token_for_unit_test';
  try {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      let calls = 0;
      const fetchImpl = (async () => {
        calls += 1;
        return jsonResponse(502, { message: 'Could not confirm' });
      }) as typeof fetch;
      await assert.rejects(
        () => soulixerRequest(method, '/services/1/power', { body: method === 'DELETE' ? undefined : { signal: 'start' }, fetchImpl, sleep: async () => {} }),
        (error: unknown) => {
          assert.ok(error instanceof SoulixerError);
          assert.equal(error.status, 502);
          assert.equal(error.upstreamStatus, 502);
          assert.match(error.message, /could not complete|confirm/i);
          return true;
        }
      );
      assert.equal(calls, 1, `${method} must be sent once`);
    }
  } finally {
    if (previous === undefined) delete process.env.SOULIXER_API_TOKEN;
    else process.env.SOULIXER_API_TOKEN = previous;
  }
});

test('missing SOULIXER_API_TOKEN fails cleanly without leaking anything', async () => {
  const previous = process.env.SOULIXER_API_TOKEN;
  delete process.env.SOULIXER_API_TOKEN;
  try {
    await assert.rejects(
      () => soulixerRequest('GET', '/services'),
      (error: unknown) => {
        assert.ok(error instanceof SoulixerError);
        assert.equal(error.status, 503);
        assert.match(error.message, /not configured/i);
        return true;
      }
    );
  } finally {
    if (previous !== undefined) process.env.SOULIXER_API_TOKEN = previous;
  }
});

/* ------------------------------ Balance ledger ---------------------------- */

test('balance adjustment plan uses the ledger direction, minor units and a stable idempotency ref', async () => {
  const { planBalanceAdjustment, buildAdjustmentTxRef } = await import('../src/lib/soulixer-admin');
  const credit = planBalanceAdjustment({ adminId: 'admin-1', userId: 'user-1', amountUsd: 25, reason: 'Goodwill credit', idempotencyKey: 'key-12345678' });
  assert.equal(credit.direction, 'CREDIT');
  assert.equal(credit.amountMinor, 2500n);
  assert.equal(credit.amountUsd, 25);
  assert.match(credit.description, /Goodwill credit/);
  assert.equal(credit.txRef, 'soulixer-adjust:admin-1:key-12345678');
  assert.equal(credit.txRef, buildAdjustmentTxRef('admin-1', 'key-12345678'));

  const debit = planBalanceAdjustment({ adminId: 'admin-1', userId: 'user-1', amountUsd: -10.5, reason: 'Manual correction', idempotencyKey: 'key-12345678' });
  assert.equal(debit.direction, 'DEBIT');
  assert.equal(debit.amountMinor, 1050n);
  assert.equal(debit.amountUsd, -10.5);
  assert.equal(debit.txRef, credit.txRef, 'same admin and key map to the same ledger reference');

  const otherAdmin = planBalanceAdjustment({ adminId: 'admin-2', userId: 'user-1', amountUsd: 5, reason: 'Manual correction', idempotencyKey: 'key-12345678' });
  assert.notEqual(otherAdmin.txRef, credit.txRef);

  assert.throws(() => planBalanceAdjustment({ adminId: 'admin-1', userId: 'user-1', amountUsd: 0, reason: 'Zero change', idempotencyKey: 'key-12345678' }), /zero/i);
  assert.throws(() => planBalanceAdjustment({ adminId: 'admin-1', userId: 'user-1', amountUsd: 10, reason: ' ', idempotencyKey: 'key-12345678' }), /reason/i);
  assert.throws(() => planBalanceAdjustment({ adminId: 'admin-1', userId: 'user-1', amountUsd: 10, reason: 'Valid reason', idempotencyKey: 'short' }), /idempotency/i);
});

test('ledger writes are idempotent and reject overdrafts (database)', async (t) => {
  let prisma: typeof import('../src/lib/prisma').prisma;
  let adjustCustomerBalance: typeof import('../src/lib/soulixer-admin').adjustCustomerBalance;
  try {
    prisma = (await import('../src/lib/prisma')).prisma;
    adjustCustomerBalance = (await import('../src/lib/soulixer-admin')).adjustCustomerBalance;
    await prisma.$connect();
    await prisma.soulixerAssignment.findFirst({ select: { id: true } });
  } catch {
    t.skip('Database is not available for the ledger integration check.');
    return;
  }

  const run = `soulixertest-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { key: 'ADMIN' } });
  const adminUser = await prisma.user.create({ data: { name: 'Test Admin', email: `${run}-admin@example.test`, passwordHash: 'unused', roleId: adminRole.id } });
  const user = await prisma.user.create({ data: { name: 'Ledger User', email: `${run}@example.test`, passwordHash: 'unused', roleId: role.id } });
  try {
    const key = `key-${crypto.randomBytes(8).toString('hex')}`;
    const first = await adjustCustomerBalance({ adminId: adminUser.id, userId: user.id, amountUsd: 50, reason: 'Ledger test credit', idempotencyKey: key });
    assert.equal(first.duplicate, false);
    assert.equal(first.balanceUsd, 50);
    assert.equal(first.balanceMinor, '5000');

    const second = await adjustCustomerBalance({ adminId: adminUser.id, userId: user.id, amountUsd: 50, reason: 'Ledger test credit', idempotencyKey: key });
    assert.equal(second.duplicate, true, 'same idempotency key returns the original movement');
    assert.equal(second.transactionId, first.transactionId);
    assert.equal(second.balanceUsd, 50, 'balance is not credited twice');

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(wallet.balanceMinor, 5000n);

    const walletTx = await prisma.walletTransaction.findUniqueOrThrow({ where: { id: first.transactionId } });
    assert.ok(walletTx.ledgerTransactionId, 'wallet transaction links to a ledger transaction');
    const entries = await prisma.ledgerEntry.findMany({ where: { transactionId: walletTx.ledgerTransactionId } });
    const debit = entries.filter((entry) => entry.direction === 'DEBIT').reduce((sum, entry) => sum + entry.amountMinor, 0n);
    const credit = entries.filter((entry) => entry.direction === 'CREDIT').reduce((sum, entry) => sum + entry.amountMinor, 0n);
    assert.equal(debit, credit, 'ledger transaction is balanced');
    assert.equal(entries.length, 2);

    const removed = await adjustCustomerBalance({ adminId: adminUser.id, userId: user.id, amountUsd: -20, reason: 'Ledger test debit', idempotencyKey: `${key}-debit` });
    assert.equal(removed.duplicate, false);
    assert.equal(removed.balanceUsd, 30);

    await assert.rejects(
      () => adjustCustomerBalance({ adminId: adminUser.id, userId: user.id, amountUsd: -100, reason: 'Too large debit', idempotencyKey: `${key}-over` }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /Insufficient wallet balance/i);
        return true;
      }
    );
    const after = await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(after.balanceMinor, 3000n, 'failed debit leaves the balance unchanged');
  } finally {
    const wallets = await prisma.wallet.findMany({ where: { userId: user.id }, select: { id: true } });
    await prisma.walletTransaction.deleteMany({ where: { userId: user.id } });
    await prisma.ledgerEntry.deleteMany({ where: { OR: [{ userId: user.id }, { walletId: { in: wallets.map((w) => w.id) } }] } });
    await prisma.ledgerTransaction.deleteMany({ where: { entries: { none: {} } } });
    await prisma.wallet.deleteMany({ where: { userId: user.id } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ userId: user.id }, { userId: adminUser.id }] } });
    await prisma.user.deleteMany({ where: { id: { in: [user.id, adminUser.id] } } });
  }
});
