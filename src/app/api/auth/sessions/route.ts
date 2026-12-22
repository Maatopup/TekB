import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { sessions } from '@/db/schema';
import { requireUser, revokeAllSessions } from '@/lib/auth';
import { ok, withApi } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withApi(async () => {
  const auth = await requireUser();
  const rows = await db
    .select({
      id: sessions.id,
      platform: sessions.platform,
      ip: sessions.ip,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, auth.user.id), isNull(sessions.revokedAt)))
    .orderBy(desc(sessions.lastSeenAt))
    .limit(20);
  return ok({ sessions: rows, current: auth.session.id });
});

export const DELETE = withApi(async () => {
  const auth = await requireUser();
  await revokeAllSessions(auth.user.id, auth.session.id);
  return ok({ revoked: true });
});
