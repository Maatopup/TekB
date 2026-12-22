import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { getTenantOrThrow } from '@/lib/tenant';
import {
  createSession,
  findUserForLogin,
  registerFailedLogin,
  verifyPassword,
} from '@/lib/auth';
import { setSessionCookies } from '@/lib/session-cookies';
import { requestIp, userAgent } from '@/lib/api';
import { enforceRateLimit } from '@/lib/rate-limit';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Native HTML form login. It works even when client-side JavaScript is stale,
 * disabled, or fails to hydrate, and it can hand the session to browsers that
 * block cookies inside an embedded preview via a bearer token in the redirect.
 */
function publicBase(request: Request): string {
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? 'localhost:3000')
    .split(',')[0]
    .trim();
  const proto = (request.headers.get('x-forwarded-proto') ?? 'https').split(',')[0].trim();
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

function back(request: Request, message: string, next: string) {
  const url = new URL('/login', publicBase(request));
  url.searchParams.set('error', message);
  if (next) url.searchParams.set('next', next);
  return NextResponse.redirect(url, 303);
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return back(request, 'Could not read the sign-in form', '');
  }

  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const nextRaw = String(form.get('next') ?? '');
  const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '';
  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  const preview = form.get('preview') === '1' || host.endsWith('.e2b.app');

  if (!email || !password) return back(request, 'Enter your email and password', next);

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const allowed = new Set([
        (request.headers.get('host') ?? '').toLowerCase(),
        (request.headers.get('x-forwarded-host') ?? '').split(',')[0].trim().toLowerCase(),
      ]);
      if (!allowed.has(new URL(origin).host.toLowerCase())) {
        return back(request, 'Request blocked. Refresh and try again.', next);
      }
    } catch {
      return back(request, 'Request blocked. Refresh and try again.', next);
    }
  }

  try {
    const tenant = await getTenantOrThrow();
    const ip = requestIp(request);
    await enforceRateLimit(`login:${tenant.id}:${ip}:${email}`, 10, 300, tenant.id);

    const user = await findUserForLogin(tenant.id, email);
    if (!user) return back(request, 'Incorrect email or password', next);
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      return back(request, 'Too many failed attempts. Try again in a few minutes.', next);
    }
    if (user.status !== 'ACTIVE') {
      return back(request, 'This account is suspended. Please contact support.', next);
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      await registerFailedLogin(user.id);
      return back(request, 'Incorrect email or password', next);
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

    const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(user.role);
    const destination = next || (isAdmin ? '/admin' : '/dashboard');
    const url = new URL(destination, publicBase(request));
    if (preview) url.searchParams.set('__preview', session.token);
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error('[login-form]', (error as Error).message);
    return back(request, 'Unable to sign in right now. Please try again.', next);
  }
}
