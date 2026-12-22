import { and, asc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { users } from '@/db/schema';
import { createUserWithWallet, requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import {
  ALL_STAFF_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  normalizePermissions,
  resolvePermissions,
} from '@/lib/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(8).max(128),
  permissions: z.array(z.string()).optional(),
});

export const GET = withApi(async () => {
  const auth = await requirePermission('staff');
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, auth.tenant.id), eq(users.role, 'STAFF')))
    .orderBy(asc(users.firstName), asc(users.lastName));

  return ok({
    staff: rows.map((user) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      status: user.status,
      permissions: resolvePermissions(user),
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    })),
    available: ALL_STAFF_PERMISSIONS,
    defaults: DEFAULT_STAFF_PERMISSIONS,
    canManage: auth.user.role === 'ADMIN' || auth.user.role === 'SUPER_ADMIN',
  });
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('staff');
  if (auth.user.role !== 'ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only an administrator can create staff accounts', 'forbidden');
  }
  const body = await parseJson(request, createSchema);
  const email = body.email.toLowerCase();
  const phone = body.phone.replace(/\s+/g, '');

  const [duplicate] = await db
    .select({ id: users.id, email: users.email, phone: users.phone })
    .from(users)
    .where(
      and(
        eq(users.tenantId, auth.tenant.id),
        or(eq(users.email, email), eq(users.phone, phone)),
      ),
    )
    .limit(1);
  if (duplicate) {
    throw new ApiError(
      409,
      duplicate.email === email ? 'A user with this email already exists' : 'A user with this phone number already exists',
      'duplicate_user',
    );
  }

  const requestedRaw = body.permissions === undefined ? [...DEFAULT_STAFF_PERMISSIONS] : body.permissions;
  if (requestedRaw.some((permission) => !ALL_STAFF_PERMISSIONS.includes(permission as never))) {
    throw new ApiError(422, 'One or more selected permissions are not recognised', 'invalid_permissions');
  }
  const requested = normalizePermissions(requestedRaw);
  if (requested.length === 0) {
    throw new ApiError(422, 'Select at least one admin section for this staff account', 'permissions_required');
  }

  const user = await createUserWithWallet({
    tenant: auth.tenant,
    firstName: body.firstName,
    lastName: body.lastName,
    email,
    phone,
    password: body.password,
    role: 'STAFF',
    permissions: requested,
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.staff.create',
    entity: 'user',
    entityId: user.id,
    meta: { email, permissions: requested },
    ip: requestIp(request),
  });

  return ok({ id: user.id, permissions: requested }, { status: 201 });
});
