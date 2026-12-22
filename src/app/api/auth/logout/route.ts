import { ok, withApi } from '@/lib/api';
import { getAuth, revokeSession } from '@/lib/auth';
import { clearSessionCookies } from '@/lib/session-cookies';
import { requestIp, userAgent } from '@/lib/api';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const auth = await getAuth();
  if (auth) {
    await revokeSession(auth.session.id);
    await writeAudit({
      tenantId: auth.tenant.id,
      actorId: auth.user.id,
      action: 'auth.logout',
      ip: requestIp(request),
      userAgent: userAgent(request),
    });
  }
  await clearSessionCookies();
  return ok({ signedOut: true });
});
