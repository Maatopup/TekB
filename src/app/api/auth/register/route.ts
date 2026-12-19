import { after } from 'next/server';
import { getTenantOrThrow } from '@/lib/tenant';
import { ok, parseJson, requestIp, userAgent, withApi } from '@/lib/api';
import { registerSchema } from '@/lib/validation';
import { createUserWithWallet, createSession } from '@/lib/auth';
import { setSessionCookies } from '@/lib/session-cookies';
import { publicUser } from '@/lib/serializers';
import { enforceRateLimit } from '@/lib/rate-limit';
import { notifyWelcome } from '@/lib/notifications';
import { writeAudit } from '@/lib/audit';
import { db } from '@/db';
import { referrals, users } from '@/db/schema';
import { and, eq } from 'drizzle-orm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  const tenant = await getTenantOrThrow();
  const ip = requestIp(request);
  await enforceRateLimit(`register:${tenant.id}:${ip}`, 12, 3600, tenant.id);

  const body = await parseJson(request, registerSchema);
  const user = await createUserWithWallet({
    tenant,
    firstName: body.firstName,
    lastName: body.lastName,
    email: body.email,
    phone: body.phone,
    password: body.password,
    referralCode: body.referralCode || null,
    ip,
  });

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
    action: 'auth.register',
    entity: 'user',
    entityId: user.id,
    ip,
    userAgent: userAgent(request),
  });

  after(async () => {
    await notifyWelcome(tenant.id, user);
    if (user.referredById) {
      const [referral] = await db
        .select()
        .from(referrals)
        .where(and(eq(referrals.tenantId, tenant.id), eq(referrals.refereeId, user.id)))
        .limit(1);
      if (referral) {
        const [referrer] = await db.select().from(users).where(eq(users.id, referral.referrerId)).limit(1);
        if (referrer) {
          const { notifyReferralSignup } = await import('@/lib/notifications');
          await notifyReferralSignup(tenant.id, referrer.id, `${user.firstName} ${user.lastName}`);
        }
      }
    }
  });

  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  const previewToken = host.endsWith('.e2b.app') ? session.token : undefined;

  return ok({ user: publicUser(user), csrfToken: session.csrfToken, previewToken }, { status: 201 });
});
