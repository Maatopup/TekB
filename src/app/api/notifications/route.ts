import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ok, paginationParams, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requireUser();
  const { limit, offset } = paginationParams(request, 30);
  const rows = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, auth.tenant.id),
        eq(notifications.userId, auth.user.id),
        eq(notifications.channel, 'IN_APP'),
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .offset(offset);
  const [unread] = await db
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(
      and(
        eq(notifications.tenantId, auth.tenant.id),
        eq(notifications.userId, auth.user.id),
        eq(notifications.channel, 'IN_APP'),
        isNull(notifications.readAt),
      ),
    );
  return ok({ notifications: rows, unread: Number(unread?.count ?? 0) });
});
