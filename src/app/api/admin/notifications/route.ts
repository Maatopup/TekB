import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { notifications, users } from '@/db/schema';
import { requirePermission } from '@/lib/auth';
import { ok, paginationParams, parseJson, requestIp, withApi } from '@/lib/api';
import { notify, type NotificationChannel } from '@/lib/notifications';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('notifications');
  const { limit, offset, page } = paginationParams(request, 40);
  const url = new URL(request.url);
  const event = url.searchParams.get('event');
  const channel = url.searchParams.get('channel');
  const status = url.searchParams.get('status');
  const conditions = [eq(notifications.tenantId, auth.tenant.id)];
  if (event) conditions.push(eq(notifications.event, event));
  if (channel) conditions.push(eq(notifications.channel, channel));
  if (status) conditions.push(eq(notifications.status, status));

  const rows = await db
    .select({
      notification: notifications,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .offset(offset);

  const [stats] = await db
    .select({
      total: sql<number>`count(*)`,
      simulated: sql<number>`sum(case when ${notifications.status} = 'SIMULATED' then 1 else 0 end)`,
      failed: sql<number>`sum(case when ${notifications.status} = 'FAILED' then 1 else 0 end)`,
      sent: sql<number>`sum(case when ${notifications.status} = 'SENT' then 1 else 0 end)`,
    })
    .from(notifications)
    .where(eq(notifications.tenantId, auth.tenant.id));

  return ok({
    notifications: rows,
    stats: {
      total: Number(stats?.total ?? 0),
      simulated: Number(stats?.simulated ?? 0),
      failed: Number(stats?.failed ?? 0),
      sent: Number(stats?.sent ?? 0),
    },
    page,
    limit,
  });
});

const broadcastSchema = z.object({
  segment: z.enum(['all', 'verified', 'unverified', 'admins']),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(1000),
  channels: z.array(z.enum(['IN_APP', 'EMAIL', 'PUSH'])).min(1).max(3).optional(),
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('notifications');
  const body = await parseJson(request, broadcastSchema);

  const conditions = [eq(users.tenantId, auth.tenant.id), eq(users.status, 'ACTIVE')];
  if (body.segment === 'verified') conditions.push(eq(users.kycStatus, 'VERIFIED'));
  if (body.segment === 'unverified') conditions.push(eq(users.kycStatus, 'UNVERIFIED'));
  if (body.segment === 'admins') conditions.push(inArray(users.role, ['ADMIN', 'SUPER_ADMIN', 'STAFF']));

  const channels: NotificationChannel[] = body.channels?.length ? body.channels : ['IN_APP'];
  const recipients = await db
    .select({ id: users.id })
    .from(users)
    .where(and(...conditions))
    .limit(channels.length === 1 && channels[0] === 'IN_APP' ? 5000 : 1000);

  if (channels.length === 1 && channels[0] === 'IN_APP') {
    // An in-app announcement only needs one insert per recipient; avoid the
    // per-user dispatch loop so a large audience still posts quickly.
    for (let offset = 0; offset < recipients.length; offset += 100) {
      const chunk = recipients.slice(offset, offset + 100);
      if (chunk.length === 0) continue;
      await db.insert(notifications).values(
        chunk.map((recipient) => ({
          tenantId: auth.tenant.id,
          userId: recipient.id,
          event: 'admin.broadcast',
          title: body.title,
          body: body.body,
          channel: 'IN_APP',
          status: 'SENT',
          sentAt: new Date(),
        })),
      );
    }
  } else {
    for (const recipient of recipients) {
      await notify({
        tenantId: auth.tenant.id,
        userId: recipient.id,
        event: 'admin.broadcast',
        title: body.title,
        body: body.body,
        channels,
      });
    }
  }

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.broadcast.sent',
    meta: { segment: body.segment, recipients: recipients.length },
    ip: requestIp(request),
  });

  return ok({ sent: recipients.length });
});
