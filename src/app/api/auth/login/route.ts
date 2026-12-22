import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import { ApiError, ok, parseJson, requestIp, userAgent, withApi } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import {
  createSession,
  findUserForLogin,
  registerFailedLogin,
  verifyPassword,
} from '@/lib/auth';
import { setSessionCookies } from '@/lib/session-cookies';
import { publicUser } from '@/lib/serializers';
import { enforceRateLimit } from '@/lib/rate-limit';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GENERIC = 'Incorrect email or password';

export const POST = withApi(async (request) => {
  const tenant = await getTenantOrThrow();
  const ip = requestIp(request);
  const body = await parseJson(request, loginSchema);
  await enforceRateLimit(`login:${tenant.id}:${ip}:${body.email}`, 10, 300, tenant.id);

  const user = await findUserForLogin(tenant.id, body.email);
  if (!user) throw new ApiError(401, GENERIC, 'invalid_credentials');

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new ApiError(423, 'Too many failed attempts. Try again in a few minutes.', 'locked');
  }
  if (user.status !== 'ACTIVE') {
    throw new ApiError(403, 'This account is suspended. Please contact support.', 'account_suspended');
  }

  const valid = await verifyPassword(body.password, user.passwordHash);
  if (!valid) {
    await registerFailedLogin(user.id);
    throw new ApiError(401, GENERIC, 'invalid_credentials');
  }

  if (user.failedLoginCount > 0 || user.lockedUntil) {
    await db.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, user.id));
  }

  const session = await createSession({
    tenantId: tenant.id,
    userId: user.id,
    ip,
    userAgent: userAgent(request),
  });
  await setSessionCookies(session);

  await writeAudit({
    tenantId: tenant.id,
    actorId: user.id,
    action: 'auth.login',
    entity: 'user',
    entityId: user.id,
    ip,
    userAgent: userAgent(request),
  });

  return ok({
    user: publicUser({ ...user, lastLoginAt: new Date() }),
    csrfToken: session.csrfToken,
    // Bearer form of this session. Browsers that block cookies in an embedded
    // preview use it instead; it is no more powerful than the session cookie.
    previewToken: session.token,
  });
});
