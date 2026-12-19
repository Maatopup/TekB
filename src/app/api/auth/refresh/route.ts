import { ok, withApi } from '@/lib/api';
import { getAuth, refreshSession } from '@/lib/auth';
import { setSessionCookies } from '@/lib/session-cookies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Rolling session refresh. The dashboard calls this quietly once a day so active
 * users are never logged out mid-session, while idle sessions still expire.
 */
export const POST = withApi(async (request) => {
  const auth = await getAuth();
  if (!auth) return ok({ refreshed: false, authenticated: false });
  const session = await refreshSession(auth);
  await setSessionCookies(session);
  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  return ok({
    refreshed: true,
    authenticated: true,
    expiresAt: session.expiresAt,
    previewToken: host.endsWith('.e2b.app') ? session.token : undefined,
  });
});
