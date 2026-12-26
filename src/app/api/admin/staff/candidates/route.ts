import { and, desc, eq, like, or } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ApiError, ok, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Customers who can be promoted into staff. Search by name, email or phone.
 * Only the current tenant is visible and only the USER role is eligible.
 */
export const GET = withApi(async (request) => {
  const auth = await requirePermission('staff');
  if (auth.user.role !== 'ADMIN' && auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Only an administrator can promote customers', 'forbidden');
  }

  const q = (new URL(request.url).searchParams.get('q') ?? '').trim();
  const term = `%${q}%`;
  const where = q
    ? and(
        eq(users.tenantId, auth.tenant.id),
        eq(users.role, 'USER'),
        or(
          like(users.firstName, term),
          like(users.lastName, term),
          like(users.email, term),
          like(users.phone, term),
        ),
      )
    : and(eq(users.tenantId, auth.tenant.id), eq(users.role, 'USER'));

  const rows = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      phone: users.phone,
      status: users.status,
      kycStatus: users.kycStatus,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt))
    .limit(15);

  return ok({ candidates: rows });
});
