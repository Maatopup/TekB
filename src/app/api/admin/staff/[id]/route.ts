import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, withTransaction } from '@/db';
import { users } from '@/db/schema';
import { hashPassword, requirePermission } from '@/lib/auth';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { ALL_STAFF_PERMISSIONS, normalizePermissions } from '@/lib/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['permissions', 'suspend', 'activate', 'reset-password']),
  permissions: z.array(z.string()).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const PATCH = withApi(async (request, context: { params: Promise<{ id: string }> }) => {
  const auth = await requirePermission('staff');
  if (auth.user.role !== 'ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only an administrator can manage staff accounts', 'forbidden');
  }
  const { id } = await context.params;
  const body = await parseJson(request, schema);

  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.tenantId, auth.tenant.id)))
    .limit(1);
  if (!target || target.role !== 'STAFF') {
    throw new ApiError(404, 'Staff account not found', 'not_found');
  }

  if (body.action === 'permissions') {
    if (!body.permissions) throw new ApiError(422, 'Choose at least one permission', 'permissions_required');
    if (body.permissions.some((permission) => !ALL_STAFF_PERMISSIONS.includes(permission as never))) {
      throw new ApiError(422, 'One or more selected permissions are not recognised', 'invalid_permissions');
    }
    const permissions = normalizePermissions(body.permissions);
    if (permissions.length === 0) {
      throw new ApiError(422, 'Select at least one admin section for this staff account', 'permissions_required');
    }
    await withTransaction(async (tx) =>
      tx
        .update(users)
        .set({ permissionsJson: permissions, updatedAt: new Date() })
        .where(eq(users.id, id)),
    );
  } else if (body.action === 'suspend' || body.action === 'activate') {
    if (id === auth.user.id && body.action === 'suspend') {
      throw new ApiError(422, 'You cannot suspend your own account', 'self_suspend');
    }
    await withTransaction(async (tx) =>
      tx
        .update(users)
        .set({ status: body.action === 'suspend' ? 'SUSPENDED' : 'ACTIVE', updatedAt: new Date() })
        .where(eq(users.id, id)),
    );
  } else if (body.action === 'reset-password') {
    if (!body.password) throw new ApiError(422, 'Enter a new password', 'password_required');
    const passwordHash = await hashPassword(body.password);
    await withTransaction(async (tx) => tx.update(users).set({ passwordHash }).where(eq(users.id, id)));
  }

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: `admin.staff.${body.action}`,
    entity: 'user',
    entityId: id,
    meta: { permissions: body.permissions },
    ip: requestIp(request),
  });

  return ok({ updated: true });
});
