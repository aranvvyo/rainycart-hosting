import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePassword, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '../src/lib/password-policy';
import { ROLES, PERMISSIONS, ROLE_PERMISSIONS } from '../prisma/rbac-defaults';

test('password policy: minimum 8 characters, nothing else forced', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.equal(validatePassword('short12'), 'Use at least 8 characters.');
  assert.equal(validatePassword('abcdefgh'), null, 'exactly 8 lowercase letters is valid');
});

test('password policy accepts simple passwords and passphrases', () => {
  for (const password of ['bluecloud88', 'myserver2026', 'simplepassword', 'cloudhosting123', 'alllowercase', 'ALLUPPERCASE', '12345678']) {
    assert.equal(validatePassword(password), null, `expected ${password} to be accepted`);
  }
});

test('password policy enforces the maximum length', () => {
  assert.equal(validatePassword('a'.repeat(PASSWORD_MAX_LENGTH)), null);
  assert.equal(validatePassword('a'.repeat(PASSWORD_MAX_LENGTH + 1)), `Use no more than ${PASSWORD_MAX_LENGTH} characters.`);
});

test('RBAC defaults: role keys and permission keys are unique', () => {
  const roleKeys = ROLES.map((role) => role.key);
  assert.equal(new Set(roleKeys).size, roleKeys.length);
  const permissionKeys = Object.keys(PERMISSIONS);
  assert.equal(new Set(permissionKeys).size, permissionKeys.length);
});

test('RBAC defaults: every permission a role references exists', () => {
  for (const [roleKey, permissionKeys] of Object.entries(ROLE_PERMISSIONS)) {
    assert.ok(ROLES.some((role) => role.key === roleKey), `role ${roleKey} must be defined`);
    for (const permissionKey of permissionKeys) {
      assert.ok(permissionKey in PERMISSIONS, `${roleKey} references unknown permission ${permissionKey}`);
    }
  }
});

test('RBAC defaults: customers and resellers never receive admin access', () => {
  assert.deepEqual(ROLE_PERMISSIONS.CUSTOMER, []);
  assert.ok(!(ROLE_PERMISSIONS.RESELLER ?? []).includes('admin.access'));
  const customer = ROLES.find((role) => role.key === 'CUSTOMER');
  assert.equal(customer?.isStaff, false);
});

test('RBAC defaults: only the expected roles are staff, and super admin holds every permission', () => {
  const staff = ROLES.filter((role) => role.isStaff).map((role) => role.key).sort();
  assert.deepEqual(staff, ['ADMIN', 'BILLING', 'SUPER_ADMIN', 'SUPPORT']);
  assert.deepEqual([...ROLE_PERMISSIONS.SUPER_ADMIN].sort(), Object.keys(PERMISSIONS).sort());
});
