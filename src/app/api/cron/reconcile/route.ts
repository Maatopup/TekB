import { eq, lt, sql } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { cronLocks, rateLimitBuckets, sessions } from '@/db/schema';
import { env } from '@/lib/env';
import { reconcileTransactions } from '@/lib/services/reconcile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorised(request: Request): boolean {
  const auth = request.headers.get('authorization');
  if (auth?.startsWith('Bearer ') && auth.slice(7) === env.cronSecret) return true;
  const url = new URL(request.url);
  return url.searchParams.get('secret') === env.cronSecret;
}

async function run(request: Request) {
  if (!authorised(request)) return Response.json({ ok: false, error: 'Unauthorised' }, { status: 401 });

  const key = 'reconcile';
  const locked = await withTransaction(async (tx) => {
    const [existing] = await tx.select().from(cronLocks).where(eq(cronLocks.key, key)).limit(1);
    if (existing && existing.expiresAt.getTime() > Date.now()) return false;
    await tx
      .insert(cronLocks)
      .values({ key, lockedAt: new Date(), expiresAt: new Date(Date.now() + 5 * 60_000) })
      .onConflictDoUpdate({
        target: cronLocks.key,
        set: { lockedAt: new Date(), expiresAt: new Date(Date.now() + 5 * 60_000) },
      });
    return true;
  });

  if (!locked) return Response.json({ ok: true, skipped: 'already running' });

  try {
    const summary = await reconcileTransactions();

    const expiredSessions = await db
      .delete(sessions)
      .where(lt(sessions.expiresAt, new Date(Date.now() - 7 * 86_400_000)))
      .returning({ id: sessions.id });

    const staleBuckets = await db
      .delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.resetAt, new Date(Date.now() - 86_400_000)))
      .returning({ key: rateLimitBuckets.key });

    await db
      .delete(cronLocks)
      .where(sql`${cronLocks.expiresAt} < ${Date.now()}`)
      .catch(() => undefined);

    return Response.json({
      ok: true,
      summary,
      cleaned: { sessions: expiredSessions.length, rateLimits: staleBuckets.length },
    });
  } catch (error) {
    console.error('[cron] reconcile failed', (error as Error).message);
    return Response.json({ ok: false, error: (error as Error).message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
