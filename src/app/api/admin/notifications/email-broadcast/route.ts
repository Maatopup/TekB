import { after } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { queueEmailBroadcast, processQueuedEmails } from '@/lib/services/email-broadcast';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  segment: z.enum(['all', 'verified', 'unverified', 'admins']).default('all'),
  subject: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(4000),
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('notifications');
  const body = await parseJson(request, schema);

  const queued = await queueEmailBroadcast({
    tenant: auth.tenant,
    segment: body.segment,
    subject: body.subject,
    body: body.body,
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.email_broadcast.queued',
    entity: 'notification',
    meta: { ...queued, segment: body.segment, subject: body.subject },
    ip: requestIp(request),
  });

  // Start delivery after the response is flushed. Cron drains anything left
  // over if the process restarts before the queue is empty.
  if (queued.queued > 0) {
    after(async () => {
      await processQueuedEmails(Math.min(queued.queued, 500)).catch((error) => {
        console.error('[email-broadcast] queue processing failed', (error as Error).message);
      });
    });
  }

  return ok(queued, { status: 202 });
});
