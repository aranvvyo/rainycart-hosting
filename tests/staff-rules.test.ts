import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayGrantOrChangeRoles } from '../src/lib/staff-rules';

test('only a Super Admin may grant or change Super Admin', () => {
  assert.equal(mayGrantOrChangeRoles('ADMIN', ['SUPER_ADMIN']), false);
  assert.equal(mayGrantOrChangeRoles('ADMIN', ['ADMIN', 'SUPER_ADMIN']), false);
  assert.equal(mayGrantOrChangeRoles('SUPPORT', [null, 'SUPER_ADMIN']), false);
  assert.equal(mayGrantOrChangeRoles('SUPER_ADMIN', ['SUPER_ADMIN']), true);
});

test('other staff changes are not restricted by this rule', () => {
  assert.equal(mayGrantOrChangeRoles('ADMIN', ['ADMIN']), true);
  assert.equal(mayGrantOrChangeRoles('ADMIN', ['SUPPORT', 'BILLING']), true);
  assert.equal(mayGrantOrChangeRoles('ADMIN', []), true);
});
