import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, withTransaction } from '@/db';
import { users } from '@/db/schema';
import { hashPassword, requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import {
  ALL_STAFF_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  normalizePermissions,
} from '@/lib/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  userId: z.string().min(1),
  permissions: z.array(z.string()).optional(),
  password: z.string().min(8).max(128).optional(),
});

/**
 * Convert an existing customer account into a staff account without creating
 * a duplicate login. Their order history, wallet and profile stay intact.
 */
export const POST = withApi(async (request) => {
  const auth = await requirePermission('staff');
  if (auth.user.role !== 'ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only an administrator can promote customers', 'forbidden');
  }

  const body = await parseJson(request, schema);
  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, body.userId), eq(users.tenantId, auth.tenant.id)))
    .limit(1);

  if (!target) throw new ApiError(404, 'Customer account not found', 'not_found');
  if (target.role === 'STAFF') throw new ApiError(409, 'This customer is already a staff member', 'already_staff');
  if (target.role !== 'USER') {
    throw new ApiError(422, 'Only customer accounts can be promoted to staff', 'invalid_role');
  }
  if (target.id === auth.user.id) throw new ApiError(422, 'You cannot promote your own account', 'self_promote');

  const requestedRaw = body.permissions === undefined ? [...DEFAULT_STAFF_PERMISSIONS] : body.permissions;
  if (requestedRaw.some((permission) => !ALL_STAFF_PERMISSIONS.includes(permission as never))) {
    throw new ApiError(422, 'One or more selected permissions are not recognised', 'invalid_permissions');
  }
  const permissions = normalizePermissions(requestedRaw);
  if (permissions.length === 0) {
    throw new ApiError(422, 'Select at least one admin section for this staff account', 'permissions_required');
  }

  const passwordHash = body.password ? await hashPassword(body.password) : undefined;

  await withTransaction(async (tx) =>
    tx
      .update(users)
      .set({
        role: 'STAFF',
        permissionsJson: permissions,
        status: 'ACTIVE',
        ...(passwordHash ? { passwordHash } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id)),
  );

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.staff.promote',
    entity: 'user',
    entityId: target.id,
    meta: { email: target.email, permissions, passwordReset: Boolean(passwordHash) },
    ip: requestIp(request),
  });

  return ok({ id: target.id, permissions }, { status: 201 });
});
