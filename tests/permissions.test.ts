import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminPath,
  firstAdminPath,
  normalizePermissions,
  resolvePermissions,
  DEFAULT_STAFF_PERMISSIONS,
} from '../src/lib/permissions';

const base = { permissionsJson: null as string[] | null };

test('admins and owners always hold every permission', () => {
  const admin = resolvePermissions({ ...base, role: 'ADMIN' });
  const owner = resolvePermissions({ ...base, role: 'SUPER_ADMIN' });
  assert.ok(admin.includes('staff'));
  assert.ok(admin.includes('providers'));
  assert.deepEqual(owner, admin);
});

test('a staff account without saved permissions gets the support defaults', () => {
  const permissions = resolvePermissions({ ...base, role: 'STAFF' });
  assert.deepEqual(permissions, DEFAULT_STAFF_PERMISSIONS);
});

test('a staff account only gets the sections that were ticked', () => {
  const permissions = resolvePermissions({ ...base, role: 'STAFF', permissionsJson: ['transactions', 'kyc'] });
  assert.deepEqual(permissions, ['transactions', 'kyc']);
});

test('unknown permission names are discarded', () => {
  assert.deepEqual(normalizePermissions(['transactions', 'root', 3]), ['transactions']);
});

test('customers never enter the admin console through a stale path', () => {
  assert.equal(canAccessAdminPath({ ...base, role: 'USER' }, '/admin'), false);
});

test('staff path access follows the assigned sections', () => {
  const staff = { ...base, role: 'STAFF', permissionsJson: ['transactions', 'customers'] };
  assert.equal(canAccessAdminPath(staff, '/admin/transactions'), true);
  assert.equal(canAccessAdminPath(staff, '/admin/transactions/DAT-1'), true);
  assert.equal(canAccessAdminPath(staff, '/admin/providers'), false);
  assert.equal(canAccessAdminPath(staff, '/admin'), false);
  assert.equal(firstAdminPath(staff), '/admin/transactions');
});

test('only the platform owner can open tenant management', () => {
  assert.equal(canAccessAdminPath({ ...base, role: 'ADMIN' }, '/admin/tenants'), false);
  assert.equal(canAccessAdminPath({ ...base, role: 'SUPER_ADMIN' }, '/admin/tenants'), true);
});
