import type { User } from './types';

/**
 * Admin capabilities are intentionally small and map one-to-one to an admin
 * section. SUPER_ADMIN and ADMIN receive every permission; STAFF receives only
 * the subset an administrator ticks on the Staff & permissions page.
 */
export const STAFF_PERMISSIONS = [
  { key: 'overview', label: 'Overview', href: '/admin', group: 'Operations' },
  { key: 'transactions', label: 'Transactions', href: '/admin/transactions', group: 'Operations' },
  { key: 'customers', label: 'Customers', href: '/admin/users', group: 'Operations' },
  { key: 'kyc', label: 'KYC queue', href: '/admin/kyc', group: 'Operations' },
  { key: 'funding', label: 'Funding & payments', href: '/admin/funding', group: 'Operations' },
  { key: 'providers', label: 'Providers & routing', href: '/admin/providers', group: 'Commerce' },
  { key: 'catalog', label: 'Plans & billers', href: '/admin/catalog', group: 'Commerce' },
  { key: 'pins', label: 'PIN inventory', href: '/admin/pins', group: 'Commerce' },
  { key: 'storefront', label: 'Storefront', href: '/admin/storefront', group: 'Commerce' },
  { key: 'referrals', label: 'Referrals', href: '/admin/referrals', group: 'Commerce' },
  { key: 'whatsapp', label: 'WhatsApp bot', href: '/admin/whatsapp', group: 'Engagement' },
  { key: 'support', label: 'Support contacts', href: '/admin/support', group: 'Engagement' },
  { key: 'notifications', label: 'Notifications', href: '/admin/notifications', group: 'Engagement' },
  { key: 'settings', label: 'Brand settings', href: '/admin/settings', group: 'Platform' },
  { key: 'staff', label: 'Staff & permissions', href: '/admin/staff', group: 'Platform' },
  { key: 'audit', label: 'Audit log', href: '/admin/audit', group: 'Platform' },
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number]['key'];

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = STAFF_PERMISSIONS.map((item) => item.key);

/** Sensible starting point for a support agent. */
export const DEFAULT_STAFF_PERMISSIONS: StaffPermission[] = [
  'transactions',
  'customers',
  'support',
];

export function normalizePermissions(value: unknown): StaffPermission[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(ALL_STAFF_PERMISSIONS);
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && allowed.has(item)))] as StaffPermission[];
}

export function resolvePermissions(user: Pick<User, 'role' | 'permissionsJson'>): StaffPermission[] {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return ALL_STAFF_PERMISSIONS;
  if (user.role !== 'STAFF') return [];
  const saved = normalizePermissions(user.permissionsJson);
  return saved.length > 0 ? saved : DEFAULT_STAFF_PERMISSIONS;
}

export function hasPermission(user: Pick<User, 'role' | 'permissionsJson'>, permission: StaffPermission): boolean {
  return resolvePermissions(user).includes(permission);
}

export function permissionForAdminPath(pathname: string): StaffPermission | null {
  const path = pathname.split('?')[0];
  if (path === '/admin' || path === '/admin/') return 'overview';
  const match = STAFF_PERMISSIONS.find(
    (item) => item.href !== '/admin' && (path === item.href || path.startsWith(`${item.href}/`)),
  );
  return match?.key ?? null;
}

export function canAccessAdminPath(
  user: Pick<User, 'role' | 'permissionsJson'>,
  pathname: string,
): boolean {
  if (pathname.startsWith('/admin/tenants')) return user.role === 'SUPER_ADMIN';
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return true;
  if (user.role !== 'STAFF') return false;
  const permission = permissionForAdminPath(pathname);
  return permission ? hasPermission(user, permission) : false;
}

export function firstAdminPath(user: Pick<User, 'role' | 'permissionsJson'>): string {
  const permissions = resolvePermissions(user);
  for (const item of STAFF_PERMISSIONS) {
    if (permissions.includes(item.key)) return item.href;
  }
  return '/dashboard';
}
