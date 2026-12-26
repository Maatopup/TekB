import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { notifications, tenants, users } from '@/db/schema';
import { sendNotificationEmail } from '@/lib/email';
import { tenantPublicUrl } from '@/lib/public-url';
import type { Tenant } from '@/lib/types';

export type BroadcastSegment = 'all' | 'verified' | 'unverified' | 'admins';

export interface QueueEmailBroadcastInput {
  tenant: Tenant;
  segment: BroadcastSegment;
  subject: string;
  body: string;
}

/**
 * Queues one EMAIL notification row per opted-in recipient. The rows are
 * durable, so a restart or a slow mail provider does not lose the broadcast;
 * `processQueuedEmails` (called immediately and by cron) drains them.
 */
export async function queueEmailBroadcast(input: QueueEmailBroadcastInput) {
  const conditions = [
    eq(users.tenantId, input.tenant.id),
    eq(users.status, 'ACTIVE'),
    eq(users.notifyEmail, true),
  ];
  if (input.segment === 'verified') conditions.push(eq(users.kycStatus, 'VERIFIED'));
  if (input.segment === 'unverified') conditions.push(eq(users.kycStatus, 'UNVERIFIED'));
  if (input.segment === 'admins') conditions.push(inArray(users.role, ['ADMIN', 'SUPER_ADMIN', 'STAFF']));

  const recipients = await db
    .select({ id: users.id })
    .from(users)
    .where(and(...conditions));

  const broadcastId = randomUUID();
  const queuedAt = new Date();
  let queued = 0;

  for (let offset = 0; offset < recipients.length; offset += 80) {
    const chunk = recipients.slice(offset, offset + 80);
    if (chunk.length === 0) continue;
    await withTransaction(async (tx) =>
      tx.insert(notifications).values(
        chunk.map((recipient) => ({
          tenantId: input.tenant.id,
          userId: recipient.id,
          event: 'admin.broadcast',
          title: input.subject.slice(0, 120),
          body: input.body.slice(0, 1000),
          channel: 'EMAIL',
          status: 'QUEUED',
          metadataJson: {
            emailQueue: true,
            broadcastId,
            subject: input.subject.slice(0, 160),
            queuedAt: queuedAt.toISOString(),
          },
        })),
      ),
    );
    queued += chunk.length;
  }

  return { queued, broadcastId };
}

export interface EmailQueueResult {
  attempted: number;
  sent: number;
  simulated: number;
  failed: number;
}

/**
 * Sends queued broadcast emails. Each row is claimed atomically so two cron
 * invocations cannot send the same email twice. Stale SENDING rows (>10 min)
 * are released back to the queue.
 */
export async function processQueuedEmails(limit = 40): Promise<EmailQueueResult> {
  const staleBefore = new Date(Date.now() - 10 * 60_000);
  await db
    .update(notifications)
    .set({ status: 'QUEUED' })
    .where(
      and(
        eq(notifications.channel, 'EMAIL'),
        eq(notifications.status, 'SENDING'),
        sql`${notifications.createdAt} < ${staleBefore.getTime()}`,
      ),
    );

  const rows = await db
    .select({ notification: notifications, user: users, tenant: tenants })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .innerJoin(tenants, eq(tenants.id, notifications.tenantId))
    .where(
      and(
        eq(notifications.channel, 'EMAIL'),
        eq(notifications.status, 'QUEUED'),
        sql`json_extract(${notifications.metadataJson}, '$.emailQueue') = 1`,
      ),
    )
    .limit(limit);

  const result: EmailQueueResult = { attempted: 0, sent: 0, simulated: 0, failed: 0 };

  for (let offset = 0; offset < rows.length; offset += 5) {
    const batch = rows.slice(offset, offset + 5);
    await Promise.all(
      batch.map(async ({ notification, user, tenant }) => {
        const [claimed] = await db
          .update(notifications)
          .set({ status: 'SENDING' })
          .where(and(eq(notifications.id, notification.id), eq(notifications.status, 'QUEUED')))
          .returning({ id: notifications.id });
        if (!claimed) return;
        result.attempted += 1;

        if (!user.notifyEmail || user.status !== 'ACTIVE') {
          await db
            .update(notifications)
            .set({ status: 'FAILED', sentAt: new Date(), metadataJson: { ...(notification.metadataJson ?? {}), error: 'Recipient unsubscribed or inactive' } })
            .where(eq(notifications.id, notification.id));
          result.failed += 1;
          return;
        }

        const metadata = (notification.metadataJson ?? {}) as Record<string, unknown>;
        const delivery = await sendNotificationEmail({
          tenant,
          to: user.email,
          toName: `${user.firstName} ${user.lastName}`.trim(),
          recipientName: user.firstName,
          event: notification.event,
          title: notification.title,
          body: notification.body,
          subject: typeof metadata.subject === 'string' ? metadata.subject : notification.title,
          metadata: { Announcement: notification.title },
          cta: { label: 'Read in your dashboard', url: `${tenantPublicUrl(tenant)}/dashboard/notifications` },
        });

        await db
          .update(notifications)
          .set({
            status: delivery.status,
            sentAt: new Date(),
            metadataJson: {
              ...metadata,
              provider: delivery.provider,
              ...(delivery.error ? { error: delivery.error } : {}),
            },
          })
          .where(eq(notifications.id, notification.id));

        if (delivery.status === 'SENT') result.sent += 1;
        else if (delivery.status === 'SIMULATED') result.simulated += 1;
        else result.failed += 1;
      }),
    );
  }

  return result;
}
