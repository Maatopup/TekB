import { z } from 'zod';
import { ApiError, ok, parseJson, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { enforceRateLimit } from '@/lib/rate-limit';
import { getTenantOrThrow } from '@/lib/tenant';
import { verifyEmailToken } from '@/lib/services/email-verification';
import { notify } from '@/lib/notifications';
import { NOTIFICATION_EVENTS } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ token: z.string().trim().min(16).max(200) });

export const POST = withApi(async (request) => {
  const tenant = await getTenantOrThrow();
  const ip = requestIp(request);
  await enforceRateLimit(`verify-email:${tenant.id}:${ip}`, 12, 3600, tenant.id);
  const body = await parseJson(request, schema);

  const result = await verifyEmailToken(body.token);
  if (!result.ok) {
    const reasons = {
      invalid: 'This verification link is not valid. Request a new one from your dashboard.',
      used: 'This verification link has already been used. Sign in to continue.',
      expired: 'This verification link has expired. Request a new one from your dashboard.',
    };
    throw new ApiError(422, reasons[result.reason], `email_verification_${result.reason}`);
  }

  await writeAudit({
    tenantId: result.user.tenantId,
    actorId: result.user.id,
    action: 'auth.email_verified',
    entity: 'user',
    entityId: result.user.id,
    meta: { alreadyVerified: result.alreadyVerified },
    ip,
  });

  if (!result.alreadyVerified) {
    await notify({
      tenantId: result.user.tenantId,
      userId: result.user.id,
      event: NOTIFICATION_EVENTS.EMAIL_VERIFIED,
      title: 'Email verified ✅',
      body: 'Your email address is confirmed. Receipts, delivery alerts and security notices will reach this inbox.',
      channels: ['IN_APP'],
    });
  }

  return ok({ verified: true, alreadyVerified: result.alreadyVerified, email: result.user.email });
});
