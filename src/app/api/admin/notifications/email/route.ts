import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { ok, parseJson, requestIp, withApi } from '@/lib/api';
import { env } from '@/lib/env';
import { emailProviderStatus, renderBrandEmail, sendNotificationEmail } from '@/lib/email';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async (request) => {
  const auth = await requirePermission('notifications');
  const status = emailProviderStatus();

  if (new URL(request.url).searchParams.get('preview') === '1') {
    const base = env.appUrl.replace(/\/$/, '');
    const html = renderBrandEmail({
      tenant: auth.tenant,
      event: 'transaction.success',
      title: 'Transaction successful ✅',
      body: 'Your MTN 1GB data plan was delivered successfully.\n\nYou can view the full receipt, provider reference and delivery details in your dashboard.',
      metadata: {
        service: 'DATA',
        recipient: '08031234567',
        amountKobo: 50000,
        reference: 'TXN-DEMO-EMAIL',
        outcome: 'SUCCESS',
      },
      cta: { label: 'View transaction', url: `${base}/dashboard/transactions/TXN-DEMO-EMAIL` },
      recipientName: auth.user.firstName,
    });
    return ok({ ...status, html });
  }

  return ok(status);
});

const testEmailSchema = z.object({
  to: z.string().trim().email().max(160).optional(),
});

export const POST = withApi(async (request) => {
  const auth = await requirePermission('notifications');
  const body = await parseJson(request, testEmailSchema);
  const status = emailProviderStatus();
  const to = body.to ?? auth.user.email;

  const result = await sendNotificationEmail({
    tenant: auth.tenant,
    to,
    toName: `${auth.user.firstName} ${auth.user.lastName}`.trim(),
    recipientName: auth.user.firstName,
    event: 'admin.email_test',
    title: 'Email notifications are working ✅',
    body: `This test email confirms that ${auth.tenant.name} can deliver transactional notifications${status.provider === 'brevo' ? ' through Brevo' : status.provider === 'smtp' ? ' through SMTP' : ''}.\n\nIf you received this message, the sender address and delivery credentials are configured correctly.`,
    metadata: { 'Sent to': to, Provider: status.provider === 'none' ? 'Not configured' : status.provider },
    cta: { label: 'Open your dashboard', url: `${env.appUrl.replace(/\/$/, '')}/dashboard` },
  });

  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'admin.email.test',
    entity: 'notification',
    meta: { to, status: result.status, provider: result.provider },
    ip: requestIp(request),
  });

  return ok({ result, status });
});
