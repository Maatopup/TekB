import { cache } from 'react';
import { cookies } from 'next/headers';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { db, withTransaction } from '@/db';
import { sessions, tenants, users, wallets } from '@/db/schema';
import { env } from './env';
import { generateReferralCode, hashToken, sha256 } from './crypto';
import { ApiError } from './api';
import { resolveTenant } from './tenant';
import { isAdminRole } from './constants';
import { hasPermission, type StaffPermission } from './permissions';
import type { AuthContext, Tenant, User } from './types';

export const SESSION_COOKIE = 'tekb_session';
export const CSRF_COOKIE = 'tekb_csrf';

const encoder = new TextEncoder();

function authKey(): Uint8Array {
  return encoder.encode(env.authSecret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export async function hashTransactionPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

export async function verifyTransactionPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash).catch(() => false);
}

export interface SessionCookiePayload {
  token: string;
  expiresAt: Date;
  csrfToken: string;
}

export async function createSession(input: {
  tenantId: string;
  userId: string;
  ip?: string;
  userAgent?: string;
  platform?: string;
}): Promise<SessionCookiePayload> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.sessionDays * 86_400_000);
  const sid = crypto.randomUUID();
  const csrfToken = crypto.randomUUID();

  const token = await new SignJWT({
    sid,
    tenantId: input.tenantId,
    role: 'session',
    csrf: csrfToken,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.userId)
    .setIssuedAt(now)
    .setIssuer('tekb')
    .setAudience('tekb-web')
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(authKey());

  await withTransaction(async (tx) => {
    await tx.insert(sessions).values({
      id: sid,
      tenantId: input.tenantId,
      userId: input.userId,
      tokenHash: hashToken(token),
      ip: input.ip?.slice(0, 60) ?? null,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
      platform: input.platform ?? 'WEB',
      expiresAt,
    });
    await tx
      .update(users)
      .set({ lastLoginAt: now, failedLoginCount: 0, lockedUntil: null })
      .where(eq(users.id, input.userId));
  });

  return { token, expiresAt, csrfToken };
}

export function sessionCookieOptions(expiresAt: Date) {
  // The app is also embedded in the workspace preview iframe, which is a
  // third-party context for *.e2b.app. SameSite=Lax cookies are withheld
  // there, so production uses SameSite=None; Secure (HTTPS only).
  const crossSite = env.isProd || process.env.COOKIE_SECURE === 'true';
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: crossSite ? ('none' as const) : ('lax' as const),
    secure: crossSite,
    partitioned: crossSite,
    path: '/',
    expires: expiresAt,
  };
}

async function readSessionFromCookie(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, authKey(), {
      issuer: 'tekb',
      audience: 'tekb-web',
    });
    const sid = payload.sid as string | undefined;
    if (!sid) return null;

    const rows = await db
      .select({ session: sessions, user: users, tenant: tenants })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(tenants, eq(tenants.id, sessions.tenantId))
      .where(
        and(
          eq(sessions.id, sid),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const storedHash = row.session.tokenHash;
    if (storedHash !== hashToken(token)) return null;
    if (row.user.status !== 'ACTIVE') return null;
    if (row.tenant.status === 'SUSPENDED') return null;

    // A session belongs to one tenant. Switching brand requires signing in
    // there; platform owners keep their session so they can inspect brands.
    const activeTenant = await resolveTenant();
    if (activeTenant && activeTenant.id !== row.tenant.id && row.user.role !== 'SUPER_ADMIN') {
      return null;
    }

    return { session: row.session, user: row.user, tenant: row.tenant };
  } catch {
    return null;
  }
}

/** Per-request cached auth lookup. Does not mutate the session. */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  return readSessionFromCookie();
});

export async function requireUser(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw new ApiError(401, 'Please sign in to continue', 'unauthenticated');
  return auth;
}

export async function requireAdmin(): Promise<AuthContext> {
  const auth = await requireUser();
  if (!isAdminRole(auth.user.role)) {
    throw new ApiError(403, 'Administrator access required', 'forbidden');
  }
  return auth;
}

/**
 * Route guard for an admin section. ADMIN and SUPER_ADMIN hold every
 * permission; STAFF must have been granted the specific capability.
 */
export async function requirePermission(permission: StaffPermission): Promise<AuthContext> {
  const auth = await requireAdmin();
  if (!hasPermission(auth.user, permission)) {
    throw new ApiError(403, 'You do not have permission to perform this action', 'forbidden');
  }
  return auth;
}

export async function requireSuperAdmin(): Promise<AuthContext> {
  const auth = await requireAdmin();
  if (auth.user.role !== 'SUPER_ADMIN') {
    throw new ApiError(403, 'Platform administrator access required', 'forbidden');
  }
  return auth;
}

/** Extends a live session (rolling, 30-day) without interrupting the user. */
export async function refreshSession(auth: AuthContext): Promise<SessionCookiePayload> {
  const expiresAt = new Date(Date.now() + env.sessionDays * 86_400_000);
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? '';
  const csrfToken = crypto.randomUUID();

  const newToken = await new SignJWT({
    sid: auth.session.id,
    tenantId: auth.tenant.id,
    role: 'session',
    csrf: csrfToken,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(auth.user.id)
    .setIssuedAt()
    .setIssuer('tekb')
    .setAudience('tekb-web')
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(authKey());

  await withTransaction(async (tx) => {
    await tx
      .update(sessions)
      .set({ expiresAt, lastSeenAt: new Date(), tokenHash: hashToken(newToken) })
      .where(eq(sessions.id, auth.session.id));
  });

  return { token: newToken, expiresAt, csrfToken };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await withTransaction(async (tx) =>
    tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId)),
  );
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await withTransaction(async (tx) => {
    const rows = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    for (const row of rows) {
      if (row.id === exceptSessionId) continue;
      await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, row.id));
    }
  });
}

export async function createUserWithWallet(input: {
  tenant: Tenant;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  referralCode?: string | null;
  role?: 'USER' | 'ADMIN' | 'STAFF' | 'SUPER_ADMIN';
  permissions?: string[] | null;
  kycStatus?: string;
  /** Defaults to true for admin-created accounts; public sign-up passes false. */
  emailVerified?: boolean;
  ip?: string;
}): Promise<User> {
  const passwordHash = await hashPassword(input.password);
  const referralCode = generateReferralCode(input.firstName);

  let referrer: User | null = null;
  if (input.referralCode && input.tenant.referralEnabled) {
    const [found] = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, input.tenant.id), eq(users.referralCode, input.referralCode.toUpperCase())))
      .limit(1);
    if (found && found.status === 'ACTIVE') referrer = found;
  }

  const user = await withTransaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        tenantId: input.tenant.id,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone: input.phone,
        passwordHash,
        referralCode,
        role: input.role ?? 'USER',
        permissionsJson: input.permissions ?? null,
        kycStatus: input.kycStatus ?? 'UNVERIFIED',
        kycLevel: input.kycStatus === 'VERIFIED' ? 1 : 0,
        emailVerifiedAt: input.emailVerified === false ? null : new Date(),
        referredById: referrer?.id ?? null,
      })
      .returning();

    await tx.insert(wallets).values({
      tenantId: input.tenant.id,
      userId: created.id,
      balance: 0,
      ledgerBalance: 0,
    });

    if (referrer) {
      const { referrals } = await import('@/db/schema');
      await tx.insert(referrals).values({
        tenantId: input.tenant.id,
        referrerId: referrer.id,
        refereeId: created.id,
        code: referrer.referralCode,
        status: 'PENDING',
        signupIp: input.ip ?? null,
      });
    }

    return created;
  });

  return user;
}

export async function findUserForLogin(tenantId: string, email: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.email, email.toLowerCase())))
    .limit(1);
  return user ?? null;
}

export async function registerFailedLogin(userId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return;
    const failedLoginCount = user.failedLoginCount + 1;
    await tx
      .update(users)
      .set({
        failedLoginCount,
        lockedUntil: failedLoginCount >= 6 ? new Date(Date.now() + 15 * 60_000) : null,
      })
      .where(eq(users.id, userId));
  });
}

export function requestFingerprint(ip: string, userAgent: string): string {
  return sha256(`${ip}:${userAgent}`).slice(0, 32);
}

/* -------------------------------------------------------------------------- */
/* Transaction PIN gate                                                       */
/* -------------------------------------------------------------------------- */

export async function assertTransactionPin(user: User, pin: string | undefined): Promise<void> {
  if (!user.transactionPinHash) return;
  if (!pin) throw new ApiError(428, 'Enter your 4-digit transaction PIN', 'pin_required');
  const valid = await verifyTransactionPin(pin, user.transactionPinHash);
  if (!valid) throw new ApiError(403, 'Incorrect transaction PIN', 'invalid_pin');
}
