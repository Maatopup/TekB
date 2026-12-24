import { requireUser } from '@/lib/auth';
import { ApiError, ok, requestIp, withApi } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { enforceRateLimit } from '@/lib/rate-limit';
import { issueEmailVerification } from '@/lib/services/email-verification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await requireUser();
  const ip = requestIp(request);
  await enforceRateLimit(`resend-verification:${auth.tenant.id}:${auth.user.id}`, 4, 3600, auth.tenant.id);

  if (auth.user.emailVerifiedAt) {
    return ok({ verified: true, sent: false, message: 'Your email is already verified.' });
  }
  if (!auth.user.email) {
    throw new ApiError(422, 'Add an email address to your profile first.', 'email_required');
  }

  const delivery = await issueEmailVerification({ tenant: auth.tenant, user: auth.user });
  await writeAudit({
    tenantId: auth.tenant.id,
    actorId: auth.user.id,
    action: 'auth.email_verification_resend',
    entity: 'user',
    entityId: auth.user.id,
    meta: { status: delivery.status, provider: delivery.provider },
    ip,
  });

  return ok({
    verified: false,
    sent: true,
    status: delivery.status,
    expiresAt: delivery.expiresAt,
    ...(delivery.verificationUrl ? { verificationUrl: delivery.verificationUrl } : {}),
  });
});
