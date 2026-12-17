import { and, eq, inArray, isNull } from 'drizzle-orm';
import { withTransaction } from '@/db';
import { notifications } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ok, parseJson, withApi } from '@/lib/api';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ ids: z.array(z.string()).max(100).optional() });

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const body = await parseJson(request, schema);
  await withTransaction(async (tx) => {
    const conditions = [
      eq(notifications.tenantId, auth.tenant.id),
      eq(notifications.userId, auth.user.id),
      isNull(notifications.readAt),
    ];
    if (body.ids?.length) conditions.push(inArray(notifications.id, body.ids));
    await tx.update(notifications).set({ readAt: new Date() }).where(and(...conditions));
  });
  return ok({ read: true });
});
