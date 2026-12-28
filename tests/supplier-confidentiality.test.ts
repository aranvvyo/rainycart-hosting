import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containsSupplierTerm, customerSafeError, scrubForCustomer } from '../src/lib/soulixer-ops';

test('customer error text never names the supplier for any status', () => {
  for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504]) {
    const text = customerSafeError(status);
    assert.equal(containsSupplierTerm(text), false, `status ${status} leaks: ${text}`);
    assert.ok(text.length > 10);
  }
});

test('scrub removes supplier-identifying keys from customer payloads', () => {
  const upstream = {
    service_id: 42,
    name: 'My server',
    uuid: 'abc',
    node: 'node-7.supplier',
    panel: { id: 1, name: 'Main' },
    domain: 'soulixer.in',
    limits: { cpu: 100, memory: 2048, disk: 10240 },
  };
  const safe = scrubForCustomer(upstream);
  assert.equal('node' in safe, false);
  assert.equal('panel' in safe, false);
  assert.equal('domain' in safe, false);
  assert.equal(safe.name, 'My server');
  assert.deepEqual(safe.limits, { cpu: 100, memory: 2048, disk: 10240 });
});

test('scrub blanks any string value that names the supplier', () => {
  const safe = scrubForCustomer([{ line: 'Soulixer started the server' }, { line: 'Server started' }]);
  assert.equal(safe[0].line, '');
  assert.equal(safe[1].line, 'Server started');
});
