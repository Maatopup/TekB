import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogs, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, paginationParams, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('audit');
  const { limit, offset } = paginationParams(request, 50);
  const rows = await db
    .select({
      log: auditLogs,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(eq(auditLogs.tenantId, auth.tenant.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(offset);
  return ok({ logs: rows });
});
